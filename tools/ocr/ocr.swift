import Foundation
import Vision
import AppKit

// Uso: swift ocr.swift <immagine> <output.json>
// Restituisce le righe riconosciute con bounding box normalizzati (origine in alto a sinistra).
let args = CommandLine.arguments
guard args.count == 3, let img = NSImage(contentsOfFile: args[1]),
      let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
  FileHandle.standardError.write("errore input\n".data(using: .utf8)!); exit(1)
}
let req = VNRecognizeTextRequest()
req.recognitionLevel = .accurate
req.recognitionLanguages = ["it-IT"]
req.usesLanguageCorrection = true
try VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
var out: [[String: Any]] = []
for obs in req.results ?? [] {
  guard let c = obs.topCandidates(1).first else { continue }
  let b = obs.boundingBox
  out.append(["t": c.string, "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height, "c": c.confidence])
}
let data = try JSONSerialization.data(withJSONObject: out, options: [])
try data.write(to: URL(fileURLWithPath: args[2]))
print("\(args[1]): \(out.count) righe")
