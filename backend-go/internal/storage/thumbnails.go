package storage

import (
	"bytes"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	"image/png"
	"io"
	"os"
)

// Raster decoding is serialized separately from history locks. Only opaque IDs
// reach attachmentPath; source metadata and active formats are never rendered.
func (s *Store) Thumbnail(id string) ([]byte, error) {
	s.MediaMu.Lock()
	defer s.MediaMu.Unlock()
	meta, file, err := s.OpenAttachment(id)
	if err != nil {
		return nil, fmt.Errorf("image is no longer available")
	}
	defer file.Close()
	name, _ := s.attachmentPath(id)
	if cached, err := os.ReadFile(name + ".thumb.png"); err == nil && len(cached) < 2*1024*1024 {
		return cached, nil
	}
	const previewBytes = 32 * 1024 * 1024
	if meta.Size > previewBytes {
		return nil, fmt.Errorf("image is too large for a preview; download the original")
	}
	data, err := io.ReadAll(io.LimitReader(file, meta.Size+1))
	if err != nil || int64(len(data)) != meta.Size {
		return nil, fmt.Errorf("image is incomplete")
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "png" && format != "jpeg" && format != "gif") || cfg.Width < 1 || cfg.Height < 1 || int64(cfg.Width)*int64(cfg.Height) > 16000000 {
		return nil, fmt.Errorf("preview supports PNG, JPEG or GIF images up to 16 megapixels")
	}
	source, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, fmt.Errorf("image could not be decoded")
	}
	width, height := cfg.Width, cfg.Height
	if width > 640 {
		height = height * 640 / width
		width = 640
	}
	if height > 480 {
		width = width * 480 / height
		height = 480
	}
	if width < 1 {
		width = 1
	}
	if height < 1 {
		height = 1
	}
	thumb := image.NewRGBA(image.Rect(0, 0, width, height))
	bounds := source.Bounds()
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			thumb.Set(x, y, source.At(bounds.Min.X+x*cfg.Width/width, bounds.Min.Y+y*cfg.Height/height))
		}
	}
	var out bytes.Buffer
	if err := png.Encode(&out, thumb); err != nil {
		return nil, fmt.Errorf("preview could not be generated")
	}
	_ = os.WriteFile(name+".thumb.png", out.Bytes(), 0600)
	return out.Bytes(), nil
}
