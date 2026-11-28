# Zhudong Knowledge Graph (竹東知識圖譜)

<p align="center"><img src="docs/assets/hero.png" alt="Zhudong Knowledge Graph" width="860"></p>

[繁體中文說明](README-zh.md) ｜ [Handover notes (中文)](docs/專案說明.md)

An interactive website that shows the people, places, industries, organizations and events of Zhudong (Hsinchu, Taiwan) as a connected map. Each dot (a **node**) is one person, place, organization or event. Each line (a **link**) is a relationship between two nodes. Click any dot to read its description and see its photos.

- Website: https://tdis-design.github.io/zhudong/
- Produced by: Transdisciplinary Design Innovation Shop (TDIS), National Yang Ming Chiao Tung University (NYCU)
- Principal investigator: Sheng-Kai Tseng (曾聖凱)
- Current data: 1,432 nodes, 807 links (November 2026)

## Who this is for

This project is maintained mainly by researchers and writers, not programmers. **You do not need to touch any code to update the content.** Text and photos are managed in two Google Sheets and a Google Drive folder.

## How to update the content

There are two separate Google Sheets. Each has its own menu.

| Sheet | What it holds | Menu | Buttons |
|---|---|---|---|
| Graph Sheet | Nodes and links | 圖譜工具 | 檢查資料（不推送） — check only; 推送 graph.json 到網站 — publish |
| Media Sheet | Photos for each node | 圖片同步 | 01 讀取資料夾圖庫 — list the photo files; 02 更新至網站資料庫 — publish |

Steps:

1. Edit the Sheet.
2. Run the check, fix any red or yellow cells, then publish.
3. Wait about 5 minutes, then reload the website with **Ctrl + Shift + R**.

The user manual (Chinese) is a single PDF, `00_竹東知識圖譜_使用說明`, in the project's Google Drive folder. Its source is in [`docs/manual_src/`](docs/manual_src/).

## What the website can do

- Knowledge graph page: search, timeline slider, color legend, information cards with photos.
- Gallery page: browse all photos.
- Home, education and workshop pages.

## Folder guide

| Folder or file | What it holds | Edit by hand? |
|---|---|---|
| `src/data/graph.json` | Nodes and links shown on the website | No. The Graph Sheet writes it. |
| `src/data/images.json` | Photo list for each node | No. The Media Sheet writes it. |
| `docs/` | User manual, technical notes, handover notes | Yes |
| `appscript/` | Copies of the programs inside the two Google Sheets, plus token instructions | Programmers only |
| `src/` (other files) | Website program code | Programmers only |
| `public/`, `index.html` | Website pages and static files | Programmers only |
| `package.json`, `package-lock.json`, `vite.config.js`, `eslint.config.js`, `.prettierrc`, `.prettierignore`, `.vscode/`, `.github/` | Build, formatting and editor settings | Programmers only |
| `LICENSE`, `LICENSE-CONTENT.md`, `CITATION.cff` | License and citation information | Rarely |

## For programmers

```bash
npm install
npm run dev        # local preview
npm run build      # build into dist/
npm run deploy     # build and publish dist/ to the gh-pages branch
```

The website reads `graph.json` and `images.json` directly from this repository, so content updates do not need a new deploy. Only changes to the website's look or features need `npm run deploy`. Technical details are in [`docs/開發技術文件.md`](docs/開發技術文件.md).

## Credits

| Role | Name |
|---|---|
| Institution | Transdisciplinary Design Innovation Shop (TDIS), National Yang Ming Chiao Tung University |
| Principal investigator | Sheng-Kai Tseng (曾聖凱) |
| Field research | |
| Content writing and editing | |
| Data and photo management | |
| Website design and development | |
| Community partners and advisors | |

## How to cite

> Tseng, S.-K., & Transdisciplinary Design Innovation Shop (TDIS), National Yang Ming Chiao Tung University. (2026). *Zhudong Knowledge Graph* [Website]. https://tdis-design.github.io/zhudong/

Machine-readable citation data is in [`CITATION.cff`](CITATION.cff).

## License

- **Program code** (`src/` program files, `appscript/`, configuration files): [MIT License](LICENSE).
- **Content** (text, data in `src/data/`, photos): [Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)](LICENSE-CONTENT.md). You may share and adapt it for non-commercial purposes if you credit the source.
- Photos and documents supplied by individuals, families or communities remain the property of their original owners. Ask before reusing them.
- This project records knowledge of local and Indigenous communities. Please respect their wishes when you reuse it, and contact TDIS first for any use beyond research and education.

## Contact

Transdisciplinary Design Innovation Shop (TDIS), National Yang Ming Chiao Tung University
Room 207, Engineering Building 1, 1001 University Road, Hsinchu 30010, Taiwan
tdis@nycu.edu.tw ｜ https://tdis.nycu.edu.tw/

Related project: [Nan-ao Knowledge Graph](https://github.com/tdis-design/nanao), built on the same system.
