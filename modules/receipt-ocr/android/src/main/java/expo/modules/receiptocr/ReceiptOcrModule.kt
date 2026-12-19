package expo.modules.receiptocr

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import androidx.exifinterface.media.ExifInterface
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream

/**
 * OCR de recibos con ML Kit (Google Play Services). recognize(uri) devuelve el
 * tamaño de la imagen leída y cada línea con su caja en píxeles de esa imagen:
 * { width, height, lines: [{ text, left, top, right, bottom }] }.
 * Lo usa src/lib/nativeOcr.ts.
 *
 * Se lee dos veces: la imagen tal cual y en negativo. Algunos recibos (Costco)
 * imprimen el total en blanco sobre negro y ML Kit no lo ve; en negativo sí.
 * De la segunda lectura solo se añaden las líneas que no estaban ya.
 */
class ReceiptOcrModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val recognizer by lazy { TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }

  override fun definition() = ModuleDefinition {
    Name("ReceiptOcr")

    AsyncFunction("recognize") { uri: String, promise: Promise ->
      val bitmap = try {
        loadBitmap(uri)
      } catch (e: Throwable) {
        promise.reject(CodedException("ERR_RECEIPT_OCR_IMAGE", "No se pudo abrir la imagen: ${e.message}", e))
        return@AsyncFunction
      }
      recognizer.process(InputImage.fromBitmap(bitmap, 0))
        .addOnSuccessListener { text ->
          val lines = linesOf(text)
          val result = { all: List<Pair<String, Rect>> ->
            promise.resolve(mapOf("width" to bitmap.width, "height" to bitmap.height, "lines" to all.map { (t, box) ->
              mapOf("text" to t, "left" to box.left, "top" to box.top, "right" to box.right, "bottom" to box.bottom)
            }))
          }
          val negative = try {
            invert(bitmap)
          } catch (_: Throwable) {
            null
          }
          if (negative == null) {
            result(lines)
            return@addOnSuccessListener
          }
          recognizer.process(InputImage.fromBitmap(negative, 0))
            .addOnSuccessListener { inverted ->
              val extra = linesOf(inverted).filter { (_, box) -> lines.none { (_, b) -> overlaps(box, b) } }
              result(lines + extra)
            }
            // la segunda lectura es un extra: si falla, vale la primera
            .addOnFailureListener { result(lines) }
            .addOnCompleteListener { negative.recycle() }
        }
        .addOnFailureListener { e ->
          promise.reject(CodedException("ERR_RECEIPT_OCR", e.message ?: "ML Kit no pudo leer la imagen", e))
        }
    }

    OnDestroy {
      recognizer.close()
    }
  }

  private fun linesOf(text: Text): List<Pair<String, Rect>> =
    text.textBlocks.flatMap { block -> block.lines.mapNotNull { line -> line.boundingBox?.let { line.text to it } } }

  /** ¿Comparten más de la mitad de la más pequeña? (la misma línea leída en las dos pasadas) */
  private fun overlaps(a: Rect, b: Rect): Boolean {
    val i = Rect()
    if (!i.setIntersect(a, b)) return false
    val small = minOf(a.width() * a.height(), b.width() * b.height())
    return small > 0 && i.width() * i.height() * 2 > small
  }

  /** La imagen en negativo: el texto blanco sobre negro pasa a negro sobre blanco. */
  private fun invert(src: Bitmap): Bitmap {
    val out = Bitmap.createBitmap(src.width, src.height, Bitmap.Config.ARGB_8888)
    val m = ColorMatrix(floatArrayOf(-1f, 0f, 0f, 0f, 255f, 0f, -1f, 0f, 0f, 255f, 0f, 0f, -1f, 0f, 255f, 0f, 0f, 0f, 1f, 0f))
    Canvas(out).drawBitmap(src, 0f, 0f, Paint().apply { colorFilter = ColorMatrixColorFilter(m) })
    return out
  }

  private fun open(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return if (parsed.scheme == null || parsed.scheme == "file") {
      File(parsed.path ?: uri).inputStream()
    } else {
      context.contentResolver.openInputStream(parsed) ?: throw IllegalStateException("sin datos")
    }
  }

  /** Abre la foto reducida a MAX_SIDE como mucho y girada según su EXIF. */
  private fun loadBitmap(uri: String): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    open(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalStateException("formato no admitido")

    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= MAX_SIDE) sample *= 2
    val decoded = open(uri).use {
      BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: throw IllegalStateException("formato no admitido")

    val orientation = try {
      open(uri).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
    } catch (_: Throwable) {
      ExifInterface.ORIENTATION_NORMAL
    }
    val matrix = Matrix()
    when (orientation) {
      ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
      ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
      ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> { matrix.postRotate(90f); matrix.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_TRANSVERSE -> { matrix.postRotate(270f); matrix.postScale(-1f, 1f) }
    }
    if (matrix.isIdentity) return decoded
    val rotated = Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
    if (rotated != decoded) decoded.recycle()
    return rotated
  }

  companion object {
    /** Igual que el lector de la web: hasta 2400 px de lado basta para un recibo. */
    private const val MAX_SIDE = 2400
  }
}
