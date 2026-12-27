# tabletop-paper-mini-pdf-ts

Pure TypeScript, zero-server engine that converts any character PNG/WebP/JPG into:

1. **1:1 Physical-Scale Foldable Paper Miniature PDFs (A4 & US Letter)** for D&D, Pathfinder, Call of Cthulhu (CoC), and tabletop skirmish games (`20 mm` Small, `25.4 mm / 1"` Medium, `50.8 mm / 2"` Large, `76.2 mm / 3"` Huge) with a `50 mm` calibration ruler bar, double-sided `180°` back panels (dark ink-saving silhouette or mirrored color), uniform white cut halos, DM unit numbering (`#1..#12`), and foldable tent or slot base tabs.
2. **512x512 Transparent VTT Tokens** for Roll20, Foundry VTT, Owlbear Rodeo, and Cocofolia, with both classic circular rings and **pop-out** framing (lower body clipped inside the ring, head/weapons breaking above the top border).

## Live Free Browser Tool (No Account, Zero Uploads)

- **English**: [Free Image to Paper Miniature & VTT Token Maker](https://almighty.you/image-to-paper-miniature)
- **Japanese (TRPG / ココフォリア)**: [画像からTRPGペーパーミニチュア・駒PDF作成](https://almighty.you/ja/image-to-paper-miniature)
- **Traditional Chinese (台灣跑團 / 桌遊紙立牌)**: [圖片轉 TRPG 紙模型立牌與 VTT 棋子](https://almighty.you/zh-tw/image-to-paper-miniature)
- **Korean (TRPG 종이 미니어처 / VTT 토큰)**: [이미지 TRPG 종이 미니어처 및 VTT 토큰 만들기](https://almighty.you/ko/image-to-paper-miniature)
- **Need original character art + matched front/back + 1:1 PDF + VTT tokens?** [Almighty Paper Miniature Maker](https://almighty.you/paper-miniature-maker)
- **Comparison guide**: [D&D Paper Miniature & VTT Token Makers Compared](https://almighty.you/blog/dnd-paper-miniature-and-vtt-token-makers-compared)

## What It Does

- `fileToCanvas(blob)` + optional corner flood-fill background removal for non-transparent JPGs
- Exact PostScript point PDF 1.4 assembly (`72 / 25.4 pt/mm`) embedding 300 DPI offscreen canvas artwork
- Automatic radial alpha dilation for clean scissors-friendly white borders (`1.0 mm` to `3.0 mm`)
- Circular & pop-out 512x512 PNG token rendering with 6 ring presets (`gold`, `silver`, `obsidian`, `crimson`, `emerald`, `none`)
- Complete ZIP bundle export via `fflate`

## License

MIT License. Built by [Almighty](https://almighty.you).
