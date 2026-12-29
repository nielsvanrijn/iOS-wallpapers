// Builds an iOS Live Photo (HEIC + MOV sharing a content identifier) from rendered PNG frames,
// and packs it as a `.pvt` bundle that the Files app on iPhone saves to Photos as one Live Photo.
//
//   live-photo make --frames <dir> --still <png> --template <mov> --out <dir/name.pvt> [--fps 60] [--still-at 0.5]
//   live-photo template <live-photo.mov> <out.mov>
//   live-photo inspect <file.mov>

import AVFoundation
import CoreImage
import Foundation
import ImageIO
import UniformTypeIdentifiers

enum Fail: Error, CustomStringConvertible {
  case usage(String), io(String)
  var description: String {
    switch self {
    case .usage(let s), .io(let s): return s
    }
  }
}

func arg(_ name: String, _ args: [String]) -> String? {
  guard let i = args.lastIndex(of: name), i + 1 < args.count else { return nil }
  return args[i + 1]
}

/// The metadata tracks of a Live Photo movie with their samples, read without decoding.
struct MetaTrack {
  let format: CMFormatDescription
  let keys: [String]
  let samples: [CMSampleBuffer]
}

func readMetaTracks(_ url: URL) throws -> [MetaTrack] {
  let asset = AVURLAsset(url: url)
  var out: [MetaTrack] = []
  for track in asset.tracks(withMediaType: .metadata) {
    guard let format = track.formatDescriptions.first.map({ $0 as! CMFormatDescription }) else { continue }
    let keys = (CMMetadataFormatDescriptionGetIdentifiers(format) as? [String]) ?? []
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: nil)
    reader.add(output)
    reader.startReading()
    var samples: [CMSampleBuffer] = []
    while let sb = output.copyNextSampleBuffer() {
      // Markers without payload carry no metadata
      guard let data = CMSampleBufferGetDataBuffer(sb), CMBlockBufferGetDataLength(data) > 0 else { continue }
      samples.append(sb)
    }
    out.append(MetaTrack(format: format, keys: keys, samples: samples))
  }
  return out
}

func retimed(_ sb: CMSampleBuffer, at pts: CMTime, duration: CMTime) throws -> CMSampleBuffer {
  var timing = CMSampleTimingInfo(duration: duration, presentationTimeStamp: pts, decodeTimeStamp: .invalid)
  var copy: CMSampleBuffer?
  let status = CMSampleBufferCreateCopyWithNewTiming(allocator: nil, sampleBuffer: sb, sampleTimingEntryCount: 1, sampleTimingArray: &timing, sampleBufferOut: &copy)
  guard status == noErr, let copy else { throw Fail.io("could not retime a metadata sample (\(status))") }
  return copy
}

func loadImage(_ url: URL) throws -> CGImage {
  guard let src = CGImageSourceCreateWithURL(url as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
    throw Fail.io("cannot read image \(url.path)")
  }
  return img
}

func pixelBuffer(from image: CGImage, pool: CVPixelBufferPool) throws -> CVPixelBuffer {
  var pb: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb)
  guard let pb else { throw Fail.io("no pixel buffer") }
  CVPixelBufferLockBaseAddress(pb, [])
  defer { CVPixelBufferUnlockBaseAddress(pb, []) }
  let ctx = CGContext(
    data: CVPixelBufferGetBaseAddress(pb), width: image.width, height: image.height, bitsPerComponent: 8,
    bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
  ctx.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
  return pb
}

func writeStill(_ image: CGImage, id: String, format: UTType, to url: URL) throws {
  guard let dest = CGImageDestinationCreateWithURL(url as CFURL, format.identifier as CFString, 1, nil) else {
    throw Fail.io("cannot write still")
  }
  // Maker note 17 is the Live Photo content identifier that pairs the still with its movie
  let props: [CFString: Any] = [
    kCGImagePropertyMakerAppleDictionary: ["17": id],
    kCGImagePropertyOrientation: 1,
    kCGImagePropertyExifDictionary: [kCGImagePropertyExifPixelXDimension: image.width, kCGImagePropertyExifPixelYDimension: image.height],
    kCGImageDestinationLossyCompressionQuality: 0.9,
  ]
  CGImageDestinationAddImage(dest, image, props as CFDictionary)
  guard CGImageDestinationFinalize(dest) else { throw Fail.io("HEIC finalize failed") }
}

func writeMovie(frames: [URL], fps: Int32, stillAt: Double, bitrate: Int, maxSide: Int, meta: [MetaTrack], id: String, to url: URL) throws {
  try? FileManager.default.removeItem(at: url)
  let first = try loadImage(frames[0])
  let (w, h) = (first.width, first.height)
  // The Lock Screen only plays movies up to 1920 px on the long side; the still keeps full resolution
  let k = min(1, Double(maxSide) / Double(max(w, h)))
  let (vw, vh) = (Int((Double(w) * k / 2).rounded()) * 2, Int((Double(h) * k / 2).rounded()) * 2)
  let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
  writer.movieTimeScale = 600

  let item = AVMutableMetadataItem()
  item.keySpace = .quickTimeMetadata
  item.key = "com.apple.quicktime.content.identifier" as NSString
  item.value = id as NSString
  item.dataType = kCMMetadataBaseDataType_UTF8 as String
  writer.metadata = [item]

  let video = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: vw,
    AVVideoHeightKey: vh,
    AVVideoScalingModeKey: AVVideoScalingModeResizeAspectFill,
    AVVideoColorPropertiesKey: [
      AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
      AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
    ],
    AVVideoCompressionPropertiesKey: [
      AVVideoAverageBitRateKey: bitrate,
      AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      AVVideoExpectedSourceFrameRateKey: fps,
    ],
  ])
  video.expectsMediaDataInRealTime = false
  video.mediaTimeScale = 600
  let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: video, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: w,
    kCVPixelBufferHeightKey as String: h,
  ])
  writer.add(video)

  let metaInputs = meta.map { track -> AVAssetWriterInput in
    let input = AVAssetWriterInput(mediaType: .metadata, outputSettings: nil, sourceFormatHint: track.format)
    input.expectsMediaDataInRealTime = false
    // Same timescales as a working wallpaper Live Photo: 1/60000 for live-photo-info, 1/600 for the still marker
    input.mediaTimeScale = track.keys.contains { $0.hasSuffix("still-image-time") } ? 600 : 60000
    writer.add(input)
    return input
  }

  guard writer.startWriting() else { throw Fail.io("writer: \(writer.error?.localizedDescription ?? "?")") }
  writer.startSession(atSourceTime: .zero)

  let frameTime = CMTime(value: 1, timescale: fps)
  let total = CMTime(value: CMTimeValue(frames.count), timescale: fps)
  for (n, frame) in frames.enumerated() {
    while !video.isReadyForMoreMediaData { usleep(2000) }
    let img = n == 0 ? first : try loadImage(frame)
    let pb = try pixelBuffer(from: img, pool: adaptor.pixelBufferPool!)
    adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(n), timescale: fps))
  }
  video.markAsFinished()

  for (track, input) in zip(meta, metaInputs) {
    let isStill = track.keys.contains { $0.hasSuffix("still-image-time") }
    if isStill, let sample = track.samples.first {
      let at = CMTimeMultiplyByFloat64(total, multiplier: stillAt)
      let pts = CMTime(value: min(CMTimeValue((at.seconds * Double(fps)).rounded()), CMTimeValue(frames.count - 1)), timescale: fps)
      while !input.isReadyForMoreMediaData { usleep(1000) }
      input.append(try retimed(sample, at: pts, duration: CMTime(value: 1, timescale: 600)))
    } else {
      // live-photo-info: all of the template's samples, laid out as the camera does (1/60 s apart, from 0.05 s)
      for (n, src) in track.samples.enumerated() {
        while !input.isReadyForMoreMediaData { usleep(1000) }
        input.append(try retimed(src, at: CMTime(value: CMTimeValue(3000 + n * 1000), timescale: 60000), duration: CMTime(value: 1000, timescale: 60000)))
      }
    }
    input.markAsFinished()
  }

  let done = DispatchSemaphore(value: 0)
  writer.finishWriting { done.signal() }
  done.wait()
  guard writer.status == .completed else { throw Fail.io("writer failed: \(writer.error?.localizedDescription ?? "?")") }
}

func make(_ args: [String]) throws {
  guard let framesDir = arg("--frames", args), let template = arg("--template", args), let out = arg("--out", args) else {
    throw Fail.usage("make --frames <dir> --template <mov> --out <name.pvt> [--still <png>] [--fps 60] [--still-at 0.5] [--still-format heic|png|jpeg] [--bitrate 6000000] [--max-side 1920]")
  }
  let fps = Int32(arg("--fps", args) ?? "60")!
  let stillAt = Double(arg("--still-at", args) ?? "0.5")!
  let bitrate = Int(arg("--bitrate", args) ?? "6000000")!
  let maxSide = Int(arg("--max-side", args) ?? "1920")!
  let stillFormat: UTType = ["png": .png, "jpeg": .jpeg][arg("--still-format", args) ?? ""] ?? .heic
  let fm = FileManager.default
  let frames = try fm.contentsOfDirectory(atPath: framesDir).filter { $0.hasSuffix(".png") }.sorted()
    .map { URL(fileURLWithPath: framesDir).appendingPathComponent($0) }
  guard !frames.isEmpty else { throw Fail.io("no PNG frames in \(framesDir)") }
  let stillIndex = min(Int((stillAt * Double(frames.count)).rounded()), frames.count - 1)
  let stillURL = arg("--still", args).map { URL(fileURLWithPath: $0) } ?? frames[stillIndex]
  let meta = try readMetaTracks(URL(fileURLWithPath: template))
  guard meta.contains(where: { $0.keys.contains { $0.hasSuffix("still-image-time") } }) else {
    throw Fail.io("template has no still-image-time track")
  }

  let bundle = URL(fileURLWithPath: out)
  let base = bundle.deletingPathExtension().lastPathComponent
  try? fm.removeItem(at: bundle)
  try fm.createDirectory(at: bundle, withIntermediateDirectories: true)
  let id = UUID().uuidString
  // A PNG still keeps the .HEIC name, as in the wallpaper-app Live Photos that animate on the Lock Screen
  try writeStill(try loadImage(stillURL), id: id, format: stillFormat, to: bundle.appendingPathComponent("\(base).\(stillFormat == .jpeg ? "JPG" : "HEIC")"))
  try writeMovie(frames: frames, fps: fps, stillAt: stillAt, bitrate: bitrate, maxSide: maxSide, meta: meta, id: id, to: bundle.appendingPathComponent("\(base).MOV"))
  let plist = try PropertyListSerialization.data(fromPropertyList: ["PFVideoComplementMetadataVersionKey": "1"], format: .xml, options: 0)
  try plist.write(to: bundle.appendingPathComponent("metadata.plist"))
  print("\(bundle.path) \(id)")
}

/// Keeps only the metadata tracks of a real Live Photo movie, as the template for `make`
func template(_ args: [String]) throws {
  guard args.count >= 2 else { throw Fail.usage("template <live-photo.mov> <out.mov>") }
  let meta = try readMetaTracks(URL(fileURLWithPath: args[0]))
  let url = URL(fileURLWithPath: args[1])
  try? FileManager.default.removeItem(at: url)
  let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
  let inputs = meta.map { t -> AVAssetWriterInput in
    let i = AVAssetWriterInput(mediaType: .metadata, outputSettings: nil, sourceFormatHint: t.format)
    i.expectsMediaDataInRealTime = false
    writer.add(i)
    return i
  }
  writer.startWriting()
  writer.startSession(atSourceTime: .zero)
  for (t, input) in zip(meta, inputs) {
    for (n, s) in t.samples.enumerated() {
      while !input.isReadyForMoreMediaData { usleep(1000) }
      input.append(try retimed(s, at: CMTime(value: CMTimeValue(n), timescale: 60), duration: CMTime(value: 1, timescale: 60)))
    }
    input.markAsFinished()
  }
  let done = DispatchSemaphore(value: 0)
  writer.finishWriting { done.signal() }
  done.wait()
  guard writer.status == .completed else { throw Fail.io("template failed: \(writer.error?.localizedDescription ?? "?")") }
  for t in meta { print(t.keys, "\(t.samples.count) samples") }
}

func inspect(_ args: [String]) throws {
  guard let path = args.first else { throw Fail.usage("inspect <file.mov>") }
  let asset = AVURLAsset(url: URL(fileURLWithPath: path))
  for item in asset.metadata { print("asset", item.identifier?.rawValue ?? "?", item.stringValue ?? item.value ?? "") }
  for t in asset.tracks {
    print("track \(t.trackID) \(t.mediaType.rawValue) \(t.naturalSize) \(t.nominalFrameRate)fps \(t.timeRange.duration.seconds)s")
  }
  for t in try readMetaTracks(URL(fileURLWithPath: path)) {
    let times = t.samples.map { CMSampleBufferGetPresentationTimeStamp($0).seconds }
    print("  meta \(t.keys) \(t.samples.count) samples, \(times.first ?? 0)–\(times.last ?? 0)s")
  }
}

let args = Array(CommandLine.arguments.dropFirst())
do {
  switch args.first {
  case "make": try make(Array(args.dropFirst()))
  case "template": try template(Array(args.dropFirst()))
  case "inspect": try inspect(Array(args.dropFirst()))
  default: throw Fail.usage("live-photo make | template | inspect")
  }
} catch {
  FileHandle.standardError.write("live-photo: \(error)\n".data(using: .utf8)!)
  exit(1)
}
