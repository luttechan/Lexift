"""Render the shared SVG into the Windows icon sizes."""
from pathlib import Path
from struct import pack

from PySide6.QtCore import QBuffer, QRectF
from PySide6.QtGui import QImage, QPainter
from PySide6.QtSvg import QSvgRenderer

root = Path(__file__).resolve().parents[1]
renderer = QSvgRenderer(str(root / 'public/lexift-mark.svg'))
if not renderer.isValid():
    raise ValueError('Invalid Lexift mark')

sizes = (16, 24, 32, 48, 64, 128, 256)
header = bytearray(pack('<HHH', 0, 1, len(sizes)))
payload = bytearray()
for size in sizes:
    pixels = QImage(size, size, QImage.Format.Format_ARGB32)
    pixels.fill(0)
    painter = QPainter(pixels)
    renderer.render(painter, QRectF(0, 0, size, size))
    painter.end()
    if size == 256:
        buffer = QBuffer()
        buffer.open(QBuffer.OpenModeFlag.WriteOnly)
        if not pixels.save(buffer, 'PNG'):
            raise RuntimeError('Could not encode the app mark')
        image = bytes(buffer.data())
        (root / 'public/lexift-mark.png').write_bytes(image)
    else:
        raw = bytes(pixels.constBits())
        stride = size * 4
        color = b''.join(raw[row*stride:(row+1)*stride] for row in reversed(range(size)))
        mask = b'\0' * ((size + 31) // 32 * 4 * size)
        image = pack('<IiiHHIIiiII', 40, size, size*2, 1, 32, 0, len(color), 0, 0, 0, 0) + color + mask
    header.extend(pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(image), 6+16*len(sizes)+len(payload)))
    payload.extend(image)

for icon in ('src-tauri/icons/icon.ico', 'engine/module/lexift.ico'):
    (root / icon).write_bytes(header + payload)
