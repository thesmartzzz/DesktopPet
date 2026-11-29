# XXL Live2D Runtime Scaffold

## 当前状态

此目录已经生成：

- `XXL.model3.json`
- `XXL.physics3.json`
- `XXL.pose3.json`
- `textures/texture_00.png`
- 10 个 `motion3.json`
- 6 个 `exp3.json`
- `live2d-manifest.json`
- 参数 ID 清单

## 关键限制

`XXL.moc3` 当前是明确标记的占位文件，不能被 Cubism SDK 加载。

真实 `.moc3` 是 Live2D Cubism Editor 根据以下内容编译导出的二进制模型：

1. 完整分层且遮挡区域补全的 PSD
2. ArtMesh 网格
3. Deformer 层级
4. 参数关键形态
5. 参数与部件绑定
6. 物理和姿势映射

当前 PSD 中仍存在 `[EMPTY]` 图层、近似抠图边缘、未补全遮挡区域及缺失配饰，因此无法自动生成可运行的 `.moc3`。

## 在 Cubism Editor 中完成

1. 导入 `XXL_Live2D_Source.psd`。
2. 修复所有 `[EMPTY]` 和遮挡补全图层。
3. 创建本文 `PARAMETER_IDS.txt` 中的参数。
4. 创建耳机、笔记本的 Parts ID，并与 `XXL.pose3.json` 对齐。
5. 绑定网格、Deformer、参数和物理。
6. 将本目录中的动作和表情作为制作目标。
7. 执行“导出为运行时文件”。
8. 用导出的真实文件覆盖：
   - `XXL.moc3`
   - `textures/`
   - 必要时覆盖 `XXL.physics3.json`
   - 必要时覆盖 `XXL.pose3.json`
   - 必要时覆盖 `motions/`
   - 必要时覆盖 `expressions/`

## 验证标准

当 `XXL.moc3` 被真实导出文件替换后，`XXL.model3.json` 才具备运行条件。
