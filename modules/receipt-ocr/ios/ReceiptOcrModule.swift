import CoreImage
import ExpoModulesCore
import ImageIO
import UIKit
import Vision

/// OCR de recibos con Apple Vision. recognize(uri) devuelve el tamaño de la
/// imagen leída (ya girada según su EXIF) y cada línea con su caja en píxeles
/// de esa imagen, con el origen arriba a la izquierda:
/// { width, height, lines: [{ text, left, top, right, bottom }] }.
/// Lo usa src/lib/nativeOcr.ts.
///
/// Se lee dos veces: la imagen tal cual y en negativo. Algunos recibos (Costco)
/// imprimen el total en blanco sobre negro y el OCR no lo ve; en negativo sí.
/// De la segunda lectura solo se añaden las líneas que no estaban ya.
public class ReceiptOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReceiptOcr")

    AsyncFunction("recognize") { (uri: String, promise: Promise) in
      guard let image = Self.loadImage(uri) else {
        promise.reject("ERR_RECEIPT_OCR_IMAGE", "No se pudo abrir la imagen")
        return
      }
      let width = image.width
      let height = image.height

      let found: [(String, CGRect)]
      do {
        found = try Self.read(image)
      } catch {
        promise.reject("ERR_RECEIPT_OCR", error.localizedDescription)
        return
      }
      // la segunda lectura es un extra: si falla, vale la primera
      let inverted = (Self.invert(image).flatMap { try? Self.read($0) } ?? [])
        .filter { extra in !found.contains { Self.overlaps($0.1, extra.1) } }
      let lines: [[String: Any]] = (found + inverted).map { text, normalized in
        // Vision da la caja normalizada (0–1) con el origen abajo a la izquierda
        let box = VNImageRectForNormalizedRect(normalized, width, height)
        return [
          "text": text,
          "left": Double(box.minX),
          "top": Double(CGFloat(height) - box.maxY),
          "right": Double(box.maxX),
          "bottom": Double(CGFloat(height) - box.minY)
        ]
      }
      promise.resolve(["width": width, "height": height, "lines": lines])
    }
  }

  /// Líneas leídas, con su caja normalizada de Vision.
  private static func read(_ image: CGImage) throws -> [(String, CGRect)] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    request.recognitionLanguages = ["es-ES", "fr-FR", "en-US"]
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
    return (request.results ?? []).compactMap { obs in
      guard let text = obs.topCandidates(1).first?.string else { return nil }
      return (text, obs.boundingBox)
    }
  }

  /// ¿Comparten más de la mitad de la más pequeña? (la misma línea leída en las dos pasadas)
  private static func overlaps(_ a: CGRect, _ b: CGRect) -> Bool {
    let i = a.intersection(b)
    if i.isNull { return false }
    let small = min(a.width * a.height, b.width * b.height)
    return small > 0 && i.width * i.height * 2 > small
  }

  /// La imagen en negativo: el texto blanco sobre negro pasa a negro sobre blanco.
  private static func invert(_ image: CGImage) -> CGImage? {
    guard let filter = CIFilter(name: "CIColorInvert") else { return nil }
    let input = CIImage(cgImage: image)
    filter.setValue(input, forKey: kCIInputImageKey)
    guard let output = filter.outputImage else { return nil }
    return CIContext().createCGImage(output, from: input.extent)
  }

  /// Abre la foto reducida a 2400 px de lado como mucho y girada según su EXIF.
  private static func loadImage(_ uri: String) -> CGImage? {
    let url = URL(string: uri).flatMap { $0.scheme == nil ? nil : $0 } ?? URL(fileURLWithPath: uri)
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 2400
    ]
    return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
  }
}
