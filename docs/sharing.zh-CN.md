# 把作品分享到网上

[English](sharing.md)

分享会给一个作品一个链接，**任何拿到链接的人**都能在浏览器里打开：只读，不需要装 Open Artifact，也不需要账号。作品仍在你的电脑上；分享服务保存一份它的文件副本，并在这个链接上提供，直到你停止分享。

这和[把作品放到站点上](hosting.zh-CN.md)不是一回事：站点是你自己运行的服务器，大家在上面登录、评论、一起编辑。分享是官方分享服务上的一份只读副本。

> **目前分享只能在命令行里做。** 作品页面和 Desktop 里的**分享**按钮会在之后的版本里提供；它们用同一组 daemon 路由，所以你在这里设的东西会在那里显示。

## 第一次分享前：登录

```bash
open-artifact account login            # 在浏览器里打开分享服务，在那里批准这台电脑
open-artifact account login --no-browser   # 改为打印地址和验证码
open-artifact account status           # 这台电脑以谁的身份登录（--json 看详情）
open-artifact account logout           # 在本机忘掉登录，并在服务那边吊销
```

登录按电脑算。服务发的令牌保存在 `~/.agents/open-artifact/share-accounts.json`（权限 `0600`）；它不会被打印、写进日志，也不会由任何路由返回。服务说它已失效（你在账号里吊销了这台电脑）时，它会被忘掉，`account login` 会重新请求。

## 分享

```bash
open-artifact share <id|url>
```

第一次分享时，命令先说明会发送什么、哪些不会发送，再问 `Share it? [y/N]`：

- **发送：**导出时会带上的那些文件，以及它的上传文件（图片、字体），放在各自的网页地址上。
- **不发送：**版本历史、评论、agent 的通道（`_agent/`）、所有点开头的文件（`.artifact.json`、`.gitignore` 等），以及网页无法提供的名字（`_share/` 这类保留目录、会落到同一个地址的两个文件）。命令会数出并列出它们。
- 大小会和服务的限额比较；服务不收的类型，或者比服务的查看器更新的运行时，会在发送任何东西之前被拒绝。

`--yes` 替你回答（在没有终端可以提问的地方，这是唯一的分享方式）。上传会显示进度，命令最后给出链接。

| 选项 | 含义 |
| --- | --- |
| `--no-copy` / `--copy` | 是否允许看的人把它复制到自己的 Open Artifact。 |
| `--auto on` / `--auto off` | 你停止修改作品 30 秒后自动更新分享。默认关闭。 |
| `--update` | 现在发送一个新版本。只上传改过的文件，其余的服务会保留。 |
| `--status` | 显示链接、上次更新时间和设置。 |
| `--refresh` | 从服务重新读取这个分享。 |
| `--stop` | 停止分享：链接立即失效，服务上的副本被删除。 |
| `list [--all] [--json]` | 你在服务上的分享，最新的在前（`--all` 连已停止的也列出）。 |

每次更新都会发送作品当前的标题。如果发送过程中有文件变了，更新会重新开始一次；第二次又变，就以 `conflict` 结束，你再运行一次即可。

打开 `--auto on` 后，daemon 监视这个文件夹，一次只发一个更新。被分享的内容没变时跳过；每次失败后等得更久（最长 30 分钟）；遇到等待也解决不了的失败（已退出登录、分享在服务那边被停止、太大、超出配额）就不再重试：`share <id> --status` 会说明原因。daemon 重新启动时，在它停着期间文件有变化的分享会被更新。

## 设置

| 键 | 默认值 | 含义 |
| --- | --- | --- |
| `share.endpoint` | `https://app.openartifact.net` | 分享服务。必须是 `https` 地址；只有本机（`localhost`、`127.0.0.1`）可以用 `http`。 |
| `share.enabled` | `true` | `false` 在这台电脑上关闭分享到网上：不再分享或更新任何东西，已分享的链接仍然有效（要停止或更新它们，先重新打开）。 |

```bash
open-artifact config set share.enabled false
open-artifact config set share.endpoint https://share.example.com
```

## 只有你能分享

分享到网上就是公开这个作品，所以只能由你决定。在 agent 的会话里，`account login` 和 `share`（分享、更新、停止或改设置）会被拒绝；`share --status`、`--refresh` 和 `share list` 可以用。agent 的工具没有任何分享的办法。daemon 对来自 agent 和其他网页的同样请求也会拒绝，并把每次分享、更新、停止、设置修改、登录和退出写进日志。

## 给 agent

- 你不能把作品分享到网上，也不要尝试（没有工具能做；CLI 在你的会话里会拒绝）。
- 用户想要网页链接时，告诉他们在自己的终端里运行 `open-artifact share <id>`；如果还没登录，先运行 `open-artifact account login`。
- 你可以读取状态：`open-artifact share <id> --status --json`。
