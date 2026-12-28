// Asks Photos' own loader whether a still and a movie form one Live Photo: `verify <file.HEIC> <file.MOV>`
import AppKit
import Photos

let urls = CommandLine.arguments.dropFirst().map { URL(fileURLWithPath: $0) }
guard urls.count == 2 else { print("usage: verify <still> <movie>"); exit(2) }
var ok = false
var finished = false
PHLivePhoto.request(withResourceFileURLs: urls, placeholderImage: nil, targetSize: .zero, contentMode: .aspectFit) { photo, info in
  if (info[PHLivePhotoInfoIsDegradedKey] as? Bool) == true { return }
  if let error = info[PHLivePhotoInfoErrorKey] { print("not a Live Photo:", error) }
  ok = photo != nil
  finished = true
}
while !finished { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
print(ok ? "Live Photo OK" : "not a Live Photo")
exit(ok ? 0 : 1)
