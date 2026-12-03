# 词汇冒险

手机优先、可离线安装的英语词汇 PWA。内置高考、四级、六级和专八词库，以默写拼写作为新词是否真正记住的唯一标准。

## 当前功能

- 用户名和密码注册、登录，同一设备保持登录状态。
- 每 150 个真正记住的新词升一级，普通用户不可修改该规则。
- 新词只显示中文释义，必须输入完全正确的英文拼写才算通过。
- 每天开始学习新词前，从已记住的单词中随机抽取 5 个热身。
- 热身体型包括中文写英文、英文选中文和听发音选中文。
- 到期单词使用间隔复习，间隔依次为 10 分钟、1 天、3 天、7 天、14 天、30 天。
- 学习日历记录每天新记住的单词数、热身答题数和复习答题数。
- 第 3、7、11、15 级设置奖励提示；第 7 级可在烤肉和火锅之间选择。
- 达到奖励阶段时自动弹窗并保留奖励记录。
- 奖励邮件由应用内部自动发送，界面不提供邮箱修改或手动发送入口。
- 首页显示距离下一级还需要真正记住多少个单词。

## 本地运行

```powershell
npm install
npm run dev
```

打开 `http://localhost:5173`。

## 构建

```powershell
npm run check
npm run build
```

## 数据说明

- 账户、学习进度、日历和奖励记录保存在当前设备浏览器的 `localStorage`。
- 同一设备可以注册多个账户，并在“我的”页面退出或切换。
- 密码仅保存哈希值，不保存明文。
- 当前版本没有云端账户系统，不同手机或不同浏览器之间不会自动同步。

## 部署

Gitee 源码仓库：<https://gitee.com/xiaohuya1/happy-word>

Gitee Pages 服务已经下线。线上站点由 GitHub Actions 从 Gitee 拉取源码，构建后发布到 GitHub Pages：

<https://xiaohu-big.github.io/happy-word/>

GitHub 工作流文件为 `.github/workflows/deploy.yml`。首次配置 GitHub Pages
发布源时，可在已登录 GitHub CLI 的 Windows 环境运行
`scripts/publish-github-bridge.ps1`。
