# Project Style (`agy-powertools-mods-project-style`)

A lightweight, independent **Companion Mod** for [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools) on Antigravity 2.0.

[English](#english) | [中文](#中文) | [Tiếng Việt](#tiếng-việt)

---

## English

### Features
1. **Per-Project Colors & Custom Icons/PNG:** Soft pastel gradients (fading cleanly to `0%` at `80%` width) and emoji or local `PNG / JPG / WebP / SVG` icons synced to project headers and all conversations in the sidebar.
2. **Per-Conversation Override:** Right-click any conversation (or open its `...` menu) to assign a custom color/icon independent of its project (also works for standalone conversations).
3. **Completion Badge (Unread) in Powertools Settings:** Replace the tiny blue unread dot with a customizable **dot**, **pill label**, or **icon** with 5 attention effects (`Static`, `Pulse`, `Ripple`, `Glow`, `Blink`), custom color picker, and size slider (`6px–16px`).
4. **Active Conversation Highlight:** Clearly distinguish the currently open conversation with a crisp `1.5px` left bar, bold/glow/shimmer title, animated gradient background, and a subtle `1px` left-to-right fading border.
5. **Local Machine Only (Hide Remote):** One toggle to hide `rc~` Remote Control projects and conversations synced from other devices without interrupting background sync or leaving blank gaps in the virtualized sidebar.
6. **13 Languages:** Automatically follows Agy Powertools' active language (`zh-CN`, `zh-TW`, `en`, `fr`, `ja`, `ko`, `de`, `es`, `ru`, `vi`, `pt-BR`, `tr`, `th`) in read-only mode.

### Install / Uninstall
```sh
# macOS / Linux
sh ./install.sh
sh ./uninstall.sh
```
```powershell
# Windows
.\install.ps1
.\uninstall.ps1
```
Reload Antigravity (`Cmd/Ctrl + Shift + P` → `Developer: Reload Window`) after installing.

### Security & Scope Disclosure
- **Zero outbound network requests** (100% local/offline).
- **Never modifies `app.asar`** or any file inside `~/.gemini/config/plugins/agy-powertools/`.
- **Read-only** access to `~/.gemini/antigravity/plugin_data/agy-powertools/settings.json` strictly for the `language` field.
- **Isolated data directory:** `~/.gemini/antigravity/plugin_data/agy-powertools-mods-project-style/` (`styles.json` and `icons/`).
- **Strict DOM & upload safety:** Zero `innerHTML`/`outerHTML`/`eval` in client injection; uploaded images are validated by magic bytes/content and capped at `512 KB`, blocking `<script>`, `<foreignObject>`, `javascript:`, and inline `on*` attributes in SVGs.
- **Sidecar:** Registers one local `127.0.0.1` token-authenticated Aux Pane sidecar (`project-style`). No MCP servers or Hooks are registered.

---

## 中文

### 功能亮点
1. **按项目自定义柔和渐变色与图标/PNG：** 左侧柔和渐变并在 `80%` 处自然淡出至透明，支持 Emoji 或本地 `PNG / JPG / WebP / SVG` 图标，自动同步至侧栏项目标题及全部会话。
2. **单会话独立覆盖：** 右键任意会话（或点击 `...` 菜单）即可单独设置颜色与图标，不跟随所属项目（也支持独立会话）。
3. **完成提醒徽标（未读）：** 集成在 **Powertools → 设置 → 侧栏与布局** 中，将小蓝点替换为可定制的 **圆点 / 文字标签 / 图标**，内置 5 种动画（静态、呼吸、波纹、发光、闪烁）、自定义颜色与大小滑块（`6px–16px`）。
4. **当前会话高亮：** 用 `1.5px` 细竖条、加粗/发光/流光文字、流动背景与左明右淡的 `1px` 渐变细边框清楚区分当前打开的会话。
5. **仅显示本机（隐藏远程）：** 一键在虚拟列表层干净隐藏其他设备通过 Remote Control（`rc~`）同步过来的项目与会话，不留空白缝隙，后台同步照常进行。
6. **13 种语言自动跟随：** 只读读取 Powertools 当前语言设置，自动切换全部 13 种界面语言。

### 安装与卸载
```sh
# macOS / Linux
sh ./install.sh
sh ./uninstall.sh
```
```powershell
# Windows
.\install.ps1
.\uninstall.ps1
```
安装后在 Antigravity 中执行 `Reload Window` 即可生效。

### 安全与权限说明
- **零外网请求**，纯本地运行。
- **绝不修改 `app.asar`** 或 `agy-powertools` 目录内任何文件。
- 仅只读读取 `~/.gemini/antigravity/plugin_data/agy-powertools/settings.json` 中的 `language` 字段。
- 私有数据隔离存放于 `~/.gemini/antigravity/plugin_data/agy-powertools-mods-project-style/`。
- 客户端脚本**不使用 `innerHTML` / `outerHTML` / `eval`**；上传图片严格校验格式与 `512 KB` 上限，SVG 拦截 `<script>`、`<foreignObject>`、`javascript:` 与 `on*` 事件属性。

---

## Tiếng Việt

### Tính năng
1. **Màu gradient dịu & Icon/PNG theo dự án:** Gradient mờ nhẹ tan về `0%` tại mốc `80%`, hỗ trợ Emoji hoặc ảnh `PNG / JPG / WebP / SVG` cục bộ, đồng bộ lên tên dự án và toàn bộ cuộc trò chuyện.
2. **Đổi màu & icon riêng từng cuộc trò chuyện:** Chuột phải (hoặc nút `...`) trên cuộc trò chuyện để đặt màu/icon độc lập không theo dự án.
3. **Nút Hoàn tất (Chưa đọc)** ngay trong **Powertools → Cài đặt → Thanh bên & Bố cục**: 3 kiểu (`Chấm tròn`, `Nhãn chữ`, `Icon`), 5 hiệu ứng (`Tĩnh`, `Nhịp thở`, `Tỏa sóng`, `Tỏa sáng`, `Nhấp nháy`), bảng màu & thanh trượt kích thước (`6px–16px`).
4. **Hiệu ứng cuộc trò chuyện đang xem:** Thanh dọc mảnh `1.5px`, chữ đậm/tỏa sáng/gradient chạy, nền chuyển động và viền gradient `1px` rõ bên trái mờ dần sang phải.
5. **Chỉ hiển thị máy cục bộ (Ẩn Remote):** Ẩn gọn các dự án & cuộc trò chuyện đồng bộ từ máy khác (`rc~`) trên thanh bên mà không tạo khoảng trống và không làm gián đoạn đồng bộ ngầm.
6. **Hỗ trợ đủ 13 ngôn ngữ** tự động khớp với ngôn ngữ anh đang chọn trong Agy Powertools.

### Cài đặt & Gỡ cài đặt
```sh
# macOS / Linux
sh ./install.sh
sh ./uninstall.sh
```
```powershell
# Windows
.\install.ps1
.\uninstall.ps1
```
