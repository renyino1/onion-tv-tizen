# 电视打包与安装

目标运行环境：Samsung Tizen TV Web App（最低版本声明为 2.3；旧型号需实机验证）
应用 ID：`orgmytvapp.MyTV`  
输出包：`/tmp/MyTV.wgt`

## 配置本地签名材料

签名证书、私钥和密码不存放在公开仓库。准备与电视开发证书配置匹配的 `author.p12`、`distributor.p12`、证书链 `.der` 和对应的 `.pwd` 文件，放进 `tools/signing/`。这些文件已加入 `.gitignore`，不会提交。

个人开屏图片可放在 `assets/heart-bg.jpg`。该文件不会提交；本机打包时会自动使用它。没有本地开屏图时，安装包使用纯色背景。

## 签名打包

在项目根目录运行：

```bash
bash tools/pack_mytv.sh
wc -c /tmp/MyTV.wgt
```

打包需要 OpenSSL，以及带 `lxml` 的 `/usr/bin/python3`。打包脚本会读取本地签名材料，不会显示密码。

Windows 上也可用 Tizen Studio 的 TV 工具链构建。项目清单为 Tizen 2.3；旧版 WebKit 会加载 `src/legacy-compat.js` 和 `src/styles-tizen-legacy.css`，其中 CSS 文件由 `python3 tools/build_legacy_css.py` 从主样式表生成。更新 `src/styles.css` 后需重新生成并提交该文件。

公开发布的 WGT 若要排除本地私人背景图，运行 `MYTV_OMIT_PRIVATE_SPLASH=1 bash tools/pack_mytv.sh`。

初始数据在 `src/initial-data.js`。首次启动时，应用会导入其中的设置、片源、观看历史和续播记录，并覆盖电视上已有的 `mytv.*` 数据。同一种子版本只导入一次；更新数据时要更新种子版本。当前种子版本为 `onion-user-data-2026-12-19-v4`，包含 11 个片源、15 条观看历史和 5 条续播记录。

## 安装并启动

先按本机环境设置电视 IP 和 SDB 可执行文件路径，再运行：

```bash
TV_IP="192.168.1.100"
SDB_BIN="/path/to/sdb"
SDB=(arch -x86_64 "$SDB_BIN")
"${SDB[@]}" start-server
"${SDB[@]}" connect "${TV_IP}:26101"
"${SDB[@]}" push /tmp/MyTV.wgt /home/owner/share/tmp/sdk_tools/MyTV.wgt
"${SDB[@]}" -s "${TV_IP}:26101" shell 0 was_kill orgmytvapp.MyTV || true
"${SDB[@]}" -s "${TV_IP}:26101" shell 0 appinstall wgt MyTV.wgt
"${SDB[@]}" pull /opt/usr/apps/orgmytvapp/res/wgt/src/app.js /tmp/tv-app.js
"${SDB[@]}" pull /opt/usr/apps/orgmytvapp/res/wgt/src/styles.css /tmp/tv-styles.css
"${SDB[@]}" pull /opt/usr/apps/orgmytvapp/res/wgt/index.html /tmp/tv-index.html
cmp /tmp/tv-app.js src/app.js && echo app_ok
cmp /tmp/tv-styles.css src/styles.css && echo css_ok
cmp /tmp/tv-index.html index.html && echo html_ok
"${SDB[@]}" -s "${TV_IP}:26101" shell 0 was_execute orgmytvapp.MyTV
```

把 `TV_IP` 改为电视的开发 IP，把 `SDB_BIN` 改为本机 SDB 工具路径。目标电视需要开启开发者模式并允许这台电脑连接。Tizen 2.x 设备上的安装、旧 WebKit 界面和 AVPlay 播放需要逐台实机核对；最低版本声明不代表每种固件都已验证。

仅重装 WGT 不一定会刷新电视桌面缓存中的应用图标。图标缓存更新说明见 [`launcher-and-splash.md`](launcher-and-splash.md)。
