# tools 工具使用说明

所有命令都在项目根目录执行。打开 macOS「终端」后先进入你保存项目的位置，例如：

```bash
cd /path/to/mytv
```

## 桌面本地预览

```bash
python3 tools/dev_server.py
```

终端显示 `MyTV preview on http://127.0.0.1:8766/` 后，在这台电脑的浏览器打开 [http://127.0.0.1:8766/](http://127.0.0.1:8766/)。保持终端窗口运行；按 **Control + C** 停止。

这个服务提供网页文件，并让电脑浏览器能读取不提供 CORS 跨域许可的 CMS 接口。默认只监听本机地址 `127.0.0.1`，手机和电视不能通过这个地址访问。若 8766 端口被占用，可以改用另一个端口：

```bash
PORT=8767 python3 tools/dev_server.py
```

然后打开 `http://127.0.0.1:8767/`。

## 电视转发服务

```bash
python3 tools/cms_relay.py
```

保持终端窗口运行；按 **Control + C** 停止。它监听电脑的局域网网卡 `0.0.0.0:8765`，只负责转发 CMS 请求，不提供应用网页。电视上的转发服务器地址必须指向这台电脑的局域网 IP 和端口，例如 `http://192.168.1.100:8765`。电脑 IP 改变后，也要在电视设置里更新地址。可在终端用 `ipconfig getifaddr en0` 查看常见的 Wi‑Fi 地址。

只有需要转发的片源才依赖此服务；直连片源不需要启动它。电脑和电视要在能互相访问的网络中。服务停止或电脑休眠后，电视上的转发请求会失败。它没有加密传输，不要把端口暴露到公网。

## 导出浏览器里的本地数据

先启动桌面本地预览服务，再在**保存了洋葱影院数据的同一浏览器、同一地址**打开：

```text
http://127.0.0.1:8766/tools/export-local-data.html
```

点击「下载本地数据」会生成 `mytv-local-data.json`，其中包含浏览器里的片源、设置、观看历史和续播进度。页面只在浏览器本地读取并生成文件，不会自行上传数据。

如果预览服务使用了其他端口，请相应修改上面的地址。不要用 `file://` 直接打开这个 HTML：文件地址和应用网页属于不同的浏览器存储空间，读不到应用已有的数据。JSON 备份可能包含片源地址和观看记录，请妥善保管。

## 打包并安装到电视

修改 `src/styles.css` 后，先运行 `python3 tools/build_legacy_css.py` 生成旧版 Tizen 使用的静态样式；检查生成文件可运行 `python3 tools/build_legacy_css.py --check`。
旧版浏览器兼容层的本地冒烟测试可运行 `node tools/test_legacy_compat.js`。

打包：

```bash
bash tools/pack_mytv.sh
```

成功后生成 `/tmp/MyTV.wgt`。脚本调用 `tools/signing/sign_mytv.py`，自动读取 `tools/signing/` 中的签名材料和密码，并为当前项目文件签名。需要本机 `/usr/bin/python3`、`lxml` 和 OpenSSL。完整的 SDB 连接、推送、安装、文件核对与启动命令见 [`../docs/tv-deployment.md`](../docs/tv-deployment.md)。

公开仓库不包含签名身份、私钥或密码。若要签名自己的电视应用，需要自行配置兼容的 Tizen 签名文件：`author.p12`、`distributor.p12`、证书链 `.der` 和对应的 `.pwd` 文件，并放在 `tools/signing/`。这些本地文件已由 `.gitignore` 排除。平时只需运行打包脚本，不用手动运行签名脚本。

个人开屏背景可保存在 `assets/heart-bg.jpg`。它被 `.gitignore` 排除，但本地打包仍会自动装入；公开仓库克隆没有这张图时，安装包会使用 CSS 纯色背景。

发布可公开下载的 WGT 时，如需确保不带本地私人背景图，运行 `MYTV_OMIT_PRIVATE_SPLASH=1 bash tools/pack_mytv.sh`。该包仍会使用本机签名材料签名。

## 文件速查

| 文件 | 用途 |
| --- | --- |
| `dev_server.py` | 电脑浏览器本地预览及 CMS 跨域代理，默认端口 8766 |
| `cms_relay.py` | 供电视按片源设置转发 CMS 请求，默认端口 8765 |
| `export-local-data.html` | 从同一浏览器的洋葱影院存储导出 JSON 备份 |
| `pack_mytv.sh` | 调用签名脚本生成 `/tmp/MyTV.wgt` |
| `signing/sign_mytv.py` | 内部签名程序，由打包脚本调用 |
| `signing/` 下证书、私钥和密码文件 | 应用签名材料，需妥善保管 |

`dev_server.py` 和 `cms_relay.py` 是两个独立服务。它们不会随应用启动，也不会因打包或安装自动运行；需要哪个，就在终端手动启动哪个。
