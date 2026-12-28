import AppKit

// Finder and Explorer use the small master in dense lists. Rasterize directly
// at each output size so vector edges stay sharp on high-density displays.
let directory = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let output = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
let regular = NSImage(contentsOf: directory.appendingPathComponent("promeo-document.svg"))!
let compact = NSImage(contentsOf: directory.appendingPathComponent("promeo-document-small.svg"))!
for size in [16, 32, 64, 128, 256, 512, 1024] {
    let icon = size <= 32 ? compact : regular
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    icon.draw(in: NSRect(x: 0, y: 0, width: size, height: size))
    NSGraphicsContext.restoreGraphicsState()
    let data = bitmap.representation(using: .png, properties: [:])!
    try data.write(to: output.appendingPathComponent("promeo-document-\(size).png"))
}
