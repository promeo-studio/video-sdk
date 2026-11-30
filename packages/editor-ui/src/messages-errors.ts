export const errorChinese: Record<string, string> = {
  "AWS credentials are missing or expired. Sign in to your AWS profile and retry.":
    "AWS 凭证缺失或过期，请重新登录本机 AWS profile 后重试。",
  "AWS denied access. Check bucket, prefix and profile permissions.":
    "AWS 拒绝访问，请检查桶、目录前缀和 profile 权限。",
  "Cloud save failed. Retry cloud save.": "云端保存失败，请重试。",
  "Create a new profile for a different bucket, region or prefix.":
    "请为不同的桶、区域或前缀新建配置。",
  "A request ID is required.": "需要请求 ID。",
  "Request ID was already used for different content.":
    "此请求 ID 已用于其他内容，请检查差异后重新提交。",
  "Project not found.": "找不到工程。",
  "Enter a project name.": "请输入工程名称。",
  "Asset version does not match the project.": "素材版本与工程不一致。",
  "Revision not found.": "找不到修订版本。",
  "The project changed. Refresh before restoring.":
    "工程已变更，请刷新后再恢复。",
  "Asset is missing. Relink the original file.": "素材缺失，请重新关联原文件。",
  "Export job not found.": "找不到导出任务。",
  "Save and refresh before exporting.": "请保存并刷新后再导出。",
  "One local export is already running.": "已有一个本地导出任务正在运行。",
  "Run setup to install the pinned render browser.":
    "请先在存储与连接中准备本地渲染环境。",
  "Finish rendering before cloud save.": "请完成渲染后再保存到云端。",
  "Select local, your own S3, or Prompthon.":
    "请选择本地、自有 S3 或 Prompthon。",
  "Method not supported.": "不支持此操作。",
  "Asset not found.": "找不到素材。",
  "Invalid connection ID.": "连接 ID 无效。",
  "Configure a Prompthon connection first.": "请先配置 Prompthon 连接。",
  "Sign in to Prompthon to continue.": "请登录 Prompthon 后继续。",
  "Your session expired. Your edits are retained; sign in again.":
    "登录已过期。修改已保留，请重新登录。",
  "Open My Space in Community to finish initialization.":
    "请在 Community 打开 My Space 完成初始化。",
  "This connection belongs to a different account.": "此连接属于其他账号。",
  "This project belongs to another account. Sign in with its original account.":
    "此工程属于其他账号，请使用原账号登录。",
  "Request exceeds the configured size limit.": "请求超过配置的大小限制。",
  "Send valid JSON.": "请输入有效的 JSON。",
  "File not found.": "找不到文件。",
  "File is missing. Select its new location.": "文件缺失，请选择新位置。",
  "Select a non-empty file.": "请选择非空文件。",
  "File changed during import. Try again.": "导入过程中文件已变化，请重试。",
  "Original file is missing. Relink it or import a new version.":
    "原文件缺失，请重新关联或导入新版本。",
  "Original file changed. Import a new version or relink the matching original.":
    "原文件内容已变化，请导入新版本或重新关联内容一致的原文件。",
  "Only referenced local files can be relinked.":
    "仅直接引用的本地文件支持重新关联。",
  "Imported asset does not match its immutable reference.":
    "导入素材与固定版本引用不一致。",
  "Invalid file name.": "文件名称无效。",
  "Asset hash does not match.": "素材内容哈希不一致。",
  "S3 asset is missing.": "S3 素材缺失。",
  "Unable to download the fixed asset.": "无法下载固定版本的素材。",
  "Configure your S3 profile first.": "请先配置自有 S3。",
  "Enter a name, region, bucket and dedicated prefix.":
    "请输入名称、区域、桶和专用前缀。",
  "Use a private bucket with public access blocked.":
    "请使用已阻止公开访问的私有桶。",
  "The stored immutable asset does not match.": "云端素材与固定版本不一致。",
  "S3 object verification failed.": "S3 文件校验失败。",
  "Save the project before exporting.": "请先保存工程再导出。",
  "Render browser setup failed.": "渲染浏览器安装失败。",
  "SVG assets must be self-contained and contain no scripts or external references.":
    "SVG 必须自包含，且不含脚本或外部资源。",
  "The project changed. Your edits are retained; refresh and resolve before resubmitting.":
    "工程已变更。修改已保留，请刷新并解决冲突后重新提交。",
  "The project changed. Your edits are retained.": "工程已变更，修改已保留。",
  "Failed to fetch": "连接失败，请检查本地服务或网络。",
  "Rendering fixed project revision": "正在渲染固定工程版本",
  "Render complete. Source and fixed assets are retained.":
    "渲染完成，源码和固定素材已保留。",
  "Export cancelled. The fixed snapshot is retained.":
    "导出已取消，固定快照已保留。",
  "The service stopped. Retry from the retained fixed snapshot.":
    "服务已停止，可从保留的固定快照重试。",
  "Upload interrupted. Retry cloud save.": "上传中断，请重试云端保存。",
  "Install and register this renderer through the local CLI.":
    "请通过本地 CLI 安装并登记渲染扩展。",
  "Publication is unavailable in this workspace.": "此工作区不支持发布。",
};
