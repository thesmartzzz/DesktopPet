# XXL Live2D 美术拆分与建模规格

> 文档状态：V1.0  
> 角色名称：XXL  
> 原画母版：3000 × 3000 px  
> 目标用途：Windows 桌面宠物  
> 目标显示高度：120–160 px  
> 动作范围：完整身体转动与大幅动作

## 1. 目标

制作一套能够支持以下桌宠行为的 Live2D 模型：

- 自然呼吸
- 随机眨眼
- 眼球持续追踪鼠标
- 坐姿晃腿
- 屏幕边缘探头
- 戴耳机听歌
- 困倦打哈欠
- 被拖动时挣扎
- 抱笔记本电脑打字
- 单击后歪头靠近鼠标观察
- 左右屏幕边缘自动切换身体朝向

---

## 2. 视觉基准

`docs/xxl-character-sheet.png` 用作以下内容的参考：

- 日系萌系 Q 版风格
- 1.5 头身比例
- 发型轮廓
- 黑框眼镜
- 面部五官方向
- 干净清爽的赛璐璐质感
- 设定页中展示的动作意图

以下内容以本文档为最终标准：

- 深蓝卫衣主体
- 白色帽子内层和白色抽绳
- 蓝色泡泡字 `XXL` 加白色描边
- 深蓝休闲长裤
- 深蓝白帆布鞋
- 深棕色瞳孔
- 深蓝头戴式耳机和白色耳罩
- 银白笔记本电脑和蓝色抽象 Logo

---

## 3. 原画制作要求

### 3.1 画布

- 尺寸：3000 × 3000 px
- 色彩空间：RGB
- 建议位深：8 bit
- 背景：透明
- 角色完整保留在安全边距内
- 顶部翘发、鞋底、手臂大幅摆动区域不得贴边
- 每个可变形部件必须补全被遮挡区域

### 3.2 角色构图

- 以正面坐姿作为建模基准。
- 四肢应保留足够间距，减少遮挡。
- 双腿可独立摆动。
- 左右手臂可独立进行打字和挣扎动作。
- 笔记本电脑必须独立拆分。
- 耳机必须独立拆分。
- 眼镜常驻，但镜片和镜框仍需独立拆分。
- 左右边缘朝向由参数和动作控制。

### 3.3 线条与上色

- 干净清爽。
- 赛璐璐上色。
- 避免过细线条，保证缩小至 120–160 px 后仍清晰。
- 小尺寸下优先保证发型、眼镜、眼睛和卫衣字样的识别度。
- 避免高频纹理。
- 避免复杂渐变。
- 阴影块数量保持克制。
- 轮廓线粗细保持稳定。

---

## 4. PSD 图层命名规范

统一使用英文、数字和下划线。

推荐格式：

```text
区域_侧别_部件_序号
```

示例：

```text
Face_Base
Eye_L_White
Eye_L_Iris
Hair_Front_01
Arm_R_Forearm
Accessory_Headphone_Band
```

禁止：

- `图层1`
- `副本`
- `新建图层`
- 重复名称
- 仅使用中文简称
- 在名称中使用无法稳定处理的特殊字符

---

## 5. 分层结构

## 5.1 头发

```text
Hair
├─ Hair_Back_Base
├─ Hair_Back_L
├─ Hair_Back_R
├─ Hair_Side_L_01
├─ Hair_Side_L_02
├─ Hair_Side_R_01
├─ Hair_Side_R_02
├─ Hair_Front_Base
├─ Hair_Front_L_01
├─ Hair_Front_L_02
├─ Hair_Front_Center
├─ Hair_Front_R_01
├─ Hair_Front_R_02
├─ Hair_Top_Tuft_01
├─ Hair_Top_Tuft_02
├─ Hair_Top_Tuft_03
├─ Hair_Flyaway_L
└─ Hair_Flyaway_R
```

要求：

- 保留蓬松碎刺外轮廓。
- 顶部翘发独立拆分。
- 刘海至少拆成 5 个主要发束。
- 左右侧发独立。
- 后发补全头部转动时可能露出的区域。
- 主要发束配置物理摆动。

## 5.2 面部

```text
Face
├─ Face_Base
├─ Ear_L
├─ Ear_R
├─ Nose
├─ Cheek_L
├─ Cheek_R
├─ Mole
└─ Face_Shadow
```

要求：

- 脸底必须完整绘制。
- 耳朵独立。
- 鼻子采用简化结构。
- 腮红独立，供表情切换。
- 面部识别点可单独保留为 `Mole`。

## 5.3 眉毛

```text
Brow
├─ Brow_L
└─ Brow_R
```

要求：

- 左右眉独立。
- 支持上下移动、角度变化和轻微形变。

## 5.4 眼睛

```text
Eye_L
├─ Eye_L_White
├─ Eye_L_Iris
├─ Eye_L_Pupil
├─ Eye_L_Highlight_01
├─ Eye_L_Highlight_02
├─ Eye_L_UpperLid
├─ Eye_L_LowerLid
├─ Eye_L_Lash
└─ Eye_L_Shadow

Eye_R
├─ Eye_R_White
├─ Eye_R_Iris
├─ Eye_R_Pupil
├─ Eye_R_Highlight_01
├─ Eye_R_Highlight_02
├─ Eye_R_UpperLid
├─ Eye_R_LowerLid
├─ Eye_R_Lash
└─ Eye_R_Shadow
```

要求：

- 深棕色瞳孔。
- 左右眼独立开合。
- 瞳孔、虹膜和高光独立。
- 支持眼球 X/Y 追踪。
- 闭眼线条单独处理或通过网格形变实现。
- 开心眼和困倦眼需要稳定的形态过渡。

## 5.5 眼镜

```text
Glasses
├─ Glasses_Frame_L
├─ Glasses_Frame_R
├─ Glasses_Bridge
├─ Glasses_Temple_L
├─ Glasses_Temple_R
├─ Glasses_Lens_L
└─ Glasses_Lens_R
```

要求：

- 圆角方框。
- 镜框默认常驻。
- 镜片透明度可调。
- 眼镜随头部运动。
- 镜框与脸部之间避免穿模。
- 镜片高光保持低强度，防止遮挡眼睛。

## 5.6 嘴部

```text
Mouth
├─ Mouth_UpperLip
├─ Mouth_LowerLip
├─ Mouth_Inner
├─ Mouth_Teeth_Upper
├─ Mouth_Teeth_Lower
├─ Mouth_Tongue
└─ Mouth_Corner
```

要求：

- 支持闭嘴、微笑、张嘴、哈欠和受惊嘴型。
- `ParamMouthOpenY` 控制开合。
- `ParamMouthForm` 控制嘴角和表情形态。
- 哈欠嘴型需要单独验证大幅张嘴时的遮挡。

## 5.7 身体与卫衣

```text
Body
├─ Neck
├─ Torso_Base
├─ Hoodie_Main
├─ Hoodie_Hood_Outer
├─ Hoodie_Hood_Inner_White
├─ Hoodie_String_L
├─ Hoodie_String_R
├─ Hoodie_Pocket
├─ Hoodie_Cuff_L
├─ Hoodie_Cuff_R
├─ Hoodie_Logo_XXL_Blue
├─ Hoodie_Logo_XXL_WhiteOutline
└─ Hoodie_Shadow
```

要求：

- 卫衣主体为深蓝色。
- 帽子内层和抽绳为白色。
- `XXL` 为蓝色泡泡字。
- 字样配置白色描边。
- 字样独立拆分，随身体形变。
- 帽子和抽绳配置轻微物理效果。
- 身体转动时保证字样不发生明显拉伸失真。

## 5.8 手臂与手

```text
Arm_L
├─ Arm_L_Upper
├─ Arm_L_Forearm
├─ Arm_L_Sleeve
├─ Hand_L_Base
├─ Hand_L_Finger_01
├─ Hand_L_Finger_02
└─ Hand_L_Finger_03

Arm_R
├─ Arm_R_Upper
├─ Arm_R_Forearm
├─ Arm_R_Sleeve
├─ Hand_R_Base
├─ Hand_R_Finger_01
├─ Hand_R_Finger_02
└─ Hand_R_Finger_03
```

要求：

- 左右手臂独立。
- 至少能完成打字、扶住屏幕边缘、挣扎和默认坐姿。
- 需要补全袖口后方和手掌遮挡区域。
- 打字动作中可用手指整体形变，不强制逐根手指独立骨骼。

## 5.9 下装与腿部

```text
Leg_L
├─ Pants_L_Upper
├─ Pants_L_Lower
├─ Shoe_L_Base
├─ Shoe_L_Sole
├─ Shoe_L_Lace
└─ Shoe_L_WhitePart

Leg_R
├─ Pants_R_Upper
├─ Pants_R_Lower
├─ Shoe_R_Base
├─ Shoe_R_Sole
├─ Shoe_R_Lace
└─ Shoe_R_WhitePart
```

要求：

- 深蓝色休闲长裤。
- 深蓝白帆布鞋。
- 左右腿独立晃动。
- 大腿与小腿至少分两段。
- 鞋底、鞋带和白色区域可按清晰度需求合并。
- 双腿晃动应略有相位差，避免机械同步。

## 5.10 耳机

```text
Accessory_Headphone
├─ Headphone_Band
├─ Headphone_Earcup_L_Blue
├─ Headphone_Earcup_R_Blue
├─ Headphone_Cushion_L_White
├─ Headphone_Cushion_R_White
└─ Headphone_Shadow
```

要求：

- 深蓝头梁。
- 白色耳罩。
- 整组可显示或隐藏。
- 支持从默认状态切换至佩戴状态。
- 佩戴时随头部转动。
- 避免与头发、耳朵和眼镜穿模。

## 5.11 笔记本电脑

```text
Accessory_Laptop
├─ Laptop_Screen_Back
├─ Laptop_Screen_Front
├─ Laptop_Keyboard_Base
├─ Laptop_Keyboard_Keys
├─ Laptop_Hinge
├─ Laptop_Logo_Blue
└─ Laptop_Shadow
```

要求：

- 银白色机身。
- 蓝色抽象 Logo。
- 整组可显示或隐藏。
- 屏幕和键盘至少分为两大部分。
- 支持轻微开合角度变化。
- 打字动作中双手正确覆盖键盘区域。

---

## 6. 建模参数

### 6.1 标准参数

```text
ParamAngleX
ParamAngleY
ParamAngleZ
ParamBodyAngleX
ParamBodyAngleY
ParamBodyAngleZ
ParamEyeBallX
ParamEyeBallY
ParamEyeLOpen
ParamEyeROpen
ParamEyeLSmile
ParamEyeRSmile
ParamBrowLY
ParamBrowRY
ParamBrowLAngle
ParamBrowRAngle
ParamMouthOpenY
ParamMouthForm
ParamBreath
```

### 6.2 项目自定义参数

```text
ParamLegL
ParamLegR
ParamKneeL
ParamKneeR
ParamArmL
ParamArmR
ParamHandL
ParamHandR
ParamTorsoLean
ParamBodyDirection
ParamAccessoryHeadphone
ParamAccessoryLaptop
ParamDragStruggle
ParamPeekOffset
ParamTypingSpeed
ParamMusicSway
ParamYawn
```

### 6.3 推荐范围

| 参数 | 范围 | 用途 |
|---|---:|---|
| ParamAngleX | -30 ～ 30 | 头部左右转 |
| ParamAngleY | -20 ～ 20 | 头部上下转 |
| ParamAngleZ | -15 ～ 15 | 歪头 |
| ParamBodyAngleX | -20 ～ 20 | 身体左右转 |
| ParamBodyAngleY | -10 ～ 10 | 身体前后变化 |
| ParamBodyAngleZ | -10 ～ 10 | 身体倾斜 |
| ParamEyeBallX | -1 ～ 1 | 眼球左右 |
| ParamEyeBallY | -1 ～ 1 | 眼球上下 |
| ParamEyeLOpen | 0 ～ 1 | 左眼开合 |
| ParamEyeROpen | 0 ～ 1 | 右眼开合 |
| ParamMouthOpenY | 0 ～ 1 | 嘴巴开合 |
| ParamMouthForm | -1 ～ 1 | 嘴型 |
| ParamLegL | -1 ～ 1 | 左腿晃动 |
| ParamLegR | -1 ～ 1 | 右腿晃动 |
| ParamAccessoryHeadphone | 0 ～ 1 | 耳机可见性/状态 |
| ParamAccessoryLaptop | 0 ～ 1 | 笔记本可见性 |
| ParamDragStruggle | 0 ～ 1 | 拖拽挣扎强度 |
| ParamPeekOffset | -1 ～ 1 | 左右探头偏移 |
| ParamTypingSpeed | 0 ～ 1 | 打字循环速度 |
| ParamMusicSway | -1 ～ 1 | 听歌摇摆 |
| ParamYawn | 0 ～ 1 | 哈欠动作进度 |

---

## 7. 物理效果

建议配置：

- 顶部翘发摆动
- 前刘海轻微延迟
- 左右侧发摆动
- 卫衣抽绳摆动
- 帽子轻微惯性
- 耳机佩戴时轻微惯性
- 双腿晃动的次级摆动
- 拖拽时头发和抽绳的反向惯性

物理效果原则：

- 桌宠显示尺寸小，摆动幅度保持清晰可见。
- 避免高频抖动。
- 避免所有部件同时同方向移动。
- 拖拽时提高惯性，松手后平滑衰减。
- 暂停状态下冻结或降低物理更新。

---

## 8. 表情规格

首发表情：

```text
exp_default_curiosity
exp_happy
exp_sleepy
exp_startled
exp_focused_typing
exp_drag_struggle
```

### 8.1 默认好奇

- 圆眼
- 深棕瞳孔
- 轻微歪头
- 嘴巴微闭或小幅张开
- 眉毛自然抬起

### 8.2 开心

- 眼睛弯曲或带笑
- 嘴角上扬
- 可显示轻微腮红

### 8.3 困倦

- 上眼睑下降
- 瞳孔略下移
- 嘴部准备进入哈欠形态
- 眉毛放松

### 8.4 受惊

- 眼睛放大
- 眉毛抬高
- 嘴巴呈小圆形
- 身体短促后缩

### 8.5 认真打字

- 眼睛专注于笔记本
- 眉毛轻微内收
- 嘴巴保持平稳
- 偶尔抬头观察

### 8.6 拖拽挣扎

- 眉毛上扬或内收
- 眼睛受惊
- 嘴巴张开
- 身体向拖动反方向倾斜

---

## 9. 动作规格

动作文件建议命名：

```text
motions/
├─ idle_01.motion3.json
├─ observe_01.motion3.json
├─ peek_left.motion3.json
├─ peek_right.motion3.json
├─ music_01.motion3.json
├─ yawn_01.motion3.json
├─ drag_struggle_loop.motion3.json
├─ drag_release.motion3.json
├─ typing_loop.motion3.json
└─ typing_end.motion3.json
```

### 9.1 idle_01

- 循环。
- 自然呼吸。
- 双腿错相晃动。
- 头发和抽绳物理效果持续。
- 眼球追踪由程序实时叠加。
- 眨眼由程序或眼睛眨眼组件叠加。

### 9.2 observe_01

- 非循环。
- 轻微歪头。
- 上半身向鼠标方向靠近。
- 动作结束返回 idle。
- 时长建议 1.2–2.0 秒。

### 9.3 peek_left / peek_right

- 非循环或短循环。
- 左右分别制作，或使用稳定镜像方案。
- 角色从边缘探出。
- 眼睛继续追踪鼠标。
- 停留后返回。

### 9.4 music_01

- 可循环。
- 耳机显示。
- 身体轻微左右摇摆。
- 眼睛闭合或半闭。
- 配合外部音符特效。

### 9.5 yawn_01

- 非循环。
- 眼睛逐渐闭合。
- 大幅张嘴。
- 身体轻微后仰。
- 动作结束恢复。

### 9.6 drag_struggle_loop

- 拖拽期间循环。
- 动作强度可由 `ParamDragStruggle` 控制。
- 身体倾斜方向由拖拽向量控制。
- 松手后播放 `drag_release`。

### 9.7 typing_loop

- 可循环。
- 笔记本显示。
- 左右手交替打字。
- 眼神主要看向电脑。
- 可插入短暂抬头观察。
- 结束时播放 `typing_end` 并隐藏笔记本。

---

## 10. 鼠标眼球追踪

程序输入：

```text
screenMouseX
screenMouseY
petWindowBounds
currentDisplayBounds
```

转换步骤：

1. 将鼠标位置转换到桌宠窗口局部坐标。
2. 计算鼠标相对于角色头部中心的方向。
3. 归一化到 `[-1, 1]`。
4. 对 X/Y 分别限幅。
5. 使用低通滤波或缓动。
6. 写入 `ParamEyeBallX` 和 `ParamEyeBallY`。

要求：

- 眼睛持续追踪。
- 眼球移动保持自然。
- 鼠标距离过远时保持最大偏移。
- 角色隐藏、暂停或锁屏时停止更新。
- 眨眼期间眼球参数可继续更新，但不可造成穿模。

---

## 11. 身体方向切换

业务方向：

```text
leftEdge
rightEdge
topEdge
bottomEdge
free
```

模型方向：

```text
facingLeft
facingRight
facingFront
```

规则：

- 吸附左边缘：角色面向右侧。
- 吸附右边缘：角色面向左侧。
- 底部坐姿：优先根据角色相对屏幕中心的位置决定朝向。
- 自由拖动：保持上一次合法朝向。
- 切换朝向时使用过渡动画，避免瞬间翻转。
- 眼镜、耳机、字样和 Logo 需要保持正确方向。
- 胸前 `XXL` 字样不得因简单镜像而反向显示。

---

## 12. Cubism 导出结构

目标目录：

```text
assets/live2d/xxl/
├─ XXL.model3.json
├─ XXL.moc3
├─ XXL.physics3.json
├─ XXL.pose3.json
├─ textures/
│  ├─ texture_00.png
│  ├─ texture_01.png
│  └─ ...
├─ motions/
│  ├─ idle_01.motion3.json
│  ├─ observe_01.motion3.json
│  ├─ peek_left.motion3.json
│  ├─ peek_right.motion3.json
│  ├─ music_01.motion3.json
│  ├─ yawn_01.motion3.json
│  ├─ drag_struggle_loop.motion3.json
│  ├─ drag_release.motion3.json
│  ├─ typing_loop.motion3.json
│  └─ typing_end.motion3.json
└─ expressions/
   ├─ default_curiosity.exp3.json
   ├─ happy.exp3.json
   ├─ sleepy.exp3.json
   ├─ startled.exp3.json
   ├─ focused_typing.exp3.json
   └─ drag_struggle.exp3.json
```

---

## 13. 业务动作映射

程序不得直接硬编码 Live2D 内部文件名和参数。

使用 `live2d-manifest.json`：

```json
{
  "model": "XXL.model3.json",
  "parameters": {
    "eyeX": "ParamEyeBallX",
    "eyeY": "ParamEyeBallY",
    "bodyDirection": "ParamBodyDirection",
    "headphone": "ParamAccessoryHeadphone",
    "laptop": "ParamAccessoryLaptop",
    "dragStruggle": "ParamDragStruggle"
  },
  "expressions": {
    "default": "default_curiosity",
    "happy": "happy",
    "sleepy": "sleepy",
    "startled": "startled",
    "typing": "focused_typing",
    "dragging": "drag_struggle"
  },
  "motions": {
    "idle": ["idle_01"],
    "observe": ["observe_01"],
    "peekLeft": ["peek_left"],
    "peekRight": ["peek_right"],
    "music": ["music_01"],
    "yawn": ["yawn_01"],
    "dragLoop": ["drag_struggle_loop"],
    "dragRelease": ["drag_release"],
    "typingLoop": ["typing_loop"],
    "typingEnd": ["typing_end"]
  },
  "accessories": {
    "glasses": {
      "defaultVisible": true
    },
    "headphone": {
      "defaultVisible": false
    },
    "laptop": {
      "defaultVisible": false
    }
  }
}
```

---

## 14. 模型适配接口

程序侧统一适配器：

```ts
interface ModelAdapter {
  loadModel(): Promise<void>;
  playMotion(group: string, index?: number): Promise<void>;
  setExpression(name: string): void;
  setParameter(id: string, value: number): void;
  setAccessoryVisible(name: string, visible: boolean): void;
  setEyeTracking(x: number, y: number): void;
  setBodyDirection(direction: "left" | "right" | "front"): void;
  pause(): void;
  resume(): void;
  destroy(): void;
}
```

真实模型缺失时使用 `MockModelAdapter`，保证桌宠程序仍能启动和调试。

---

## 15. 美术交付物

必须交付：

- 原始分层 PSD
- Cubism 工程文件
- `XXL.model3.json`
- `XXL.moc3`
- 纹理文件
- 物理文件
- 姿势文件
- 动作文件
- 表情文件
- `live2d-manifest.json`
- 图层清单
- 参数清单
- 动作预览视频或 GIF
- 模型使用说明
- 商用与修改授权说明

---

## 16. 模型验收清单

### 16.1 外观

- 发型保持蓬松碎刺轮廓。
- 深棕瞳色正确。
- 圆角方形黑框眼镜常驻。
- 卫衣主体为深蓝。
- 帽子内层和抽绳为白色。
- `XXL` 为蓝色泡泡字加白色描边。
- 下装和鞋子配色正确。
- 耳机和笔记本样式正确。

### 16.2 变形

- 头部 X/Y/Z 转动自然。
- 身体可进行左右转动和前后倾斜。
- 大幅动作时脸部不破碎。
- 眼镜不穿模。
- 头发边缘无明显空洞。
- 卫衣 Logo 不发生严重扭曲。
- 左右腿可独立晃动。
- 左右手可完成打字和挣扎。

### 16.3 动作

- Idle 可无缝循环。
- 鼠标眼球追踪自然。
- Peek 左右方向正确。
- Music 配饰切换正确。
- Yawn 嘴型完整。
- DragStruggle 可连续循环。
- Typing 中手部和电脑位置正确。
- 动作结束可回到 Idle。
- 动作之间无明显跳帧。

### 16.4 小尺寸验证

分别在以下高度测试：

```text
120 px
140 px
160 px
200 px
```

检查：

- 眼睛仍清晰。
- 眼镜轮廓可辨识。
- 发型轮廓稳定。
- `XXL` 字样可识别。
- 耳机和笔记本可辨识。
- 动作幅度可感知。
- 不出现明显闪烁或锯齿。

---

## 17. 制作流程

```text
角色设定图确认
→ AI 生成原画草图
→ 人工修正比例与细节
→ 完成无遮挡全身原画
→ 按本规范拆分 PSD
→ Cubism 建模
→ 参数绑定
→ 物理效果
→ 表情制作
→ 六个动作制作
→ 导出模型
→ 生成 manifest
→ Electron 项目接入
→ 小尺寸测试
→ Windows 多显示器测试
```
