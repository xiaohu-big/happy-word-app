# 词汇冒险

一个手机优先、可离线安装的双人英语词汇 PWA。内置高考、四级、六级和专八词库，支持间隔复习、自定义奖励关卡、奖励记录与 EmailJS 邮件提醒。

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

## 数据

- 学习进度和奖励记录保存在浏览器 `localStorage`。
- “我”和“媳妇”是两个独立档案。
- 每个浏览器保存各自的数据，不会自动跨设备同步。
- 默认奖励通知邮箱为 `1165872335@qq.com`，可在设置页修改。

## Gitee Pages

Git 仓库：<https://gitee.com/xiaohuya1/happy-word>

源码保存在 Gitee 的 `master` 分支。Gitee Pages 服务已经下线，因此线上站点由 GitHub Actions 从 Gitee 拉取源码，构建后发布到 GitHub Pages：

<https://xiaohu-big.github.io/happy-word/>

GitHub 工作流文件为 `.github/workflows/deploy.yml`。首次配置 GitHub Pages
发布源时，可在已登录 GitHub CLI 的 Windows 环境运行
`scripts/publish-github-bridge.ps1`。
