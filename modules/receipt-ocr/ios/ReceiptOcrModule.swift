import ExpoModulesCore
import ImageIO
import UIKit
import Vision

/// OCR de recibos con Apple Vision. recognize(uri) devuelve el tamaño de la
/// imagen leída (ya girada según su EXIF) y cada línea con su caja en píxeles
/// de esa imagen, con el origen arriba a la izquierda:
/// { width, height, lines: [{ text, left, top, right, bottom }] }.
/// Lo usa src/lib/nativeOcr.ts.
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

      let request = VNRecognizeTextRequest { request, error in
        if let error {
          promise.reject("ERR_RECEIPT_OCR", error.localizedDescription)
          return
        }
        let observations = request.results as? [VNRecognizedTextObservation] ?? []
        let lines: [[String: Any]] = observations.compactMap { obs in
          guard let text = obs.topCandidates(1).first?.string else { return nil }
          // Vision da la caja normalizada (0–1) con el origen abajo a la izquierda
          let box = VNImageRectForNormalizedRect(obs.boundingBox, width, height)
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
      request.recognitionLevel = .accurate
      request.usesLanguageCorrection = true
      request.recognitionLanguages = ["es-ES", "fr-FR", "en-US"]

      do {
        try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
      } catch {
        promise.reject("ERR_RECEIPT_OCR", error.localizedDescription)
      }
    }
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
