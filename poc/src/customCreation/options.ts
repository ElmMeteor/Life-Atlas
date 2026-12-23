export const sizes = [
  { name: '竖版 3:4', width: 570, height: 760 },
  { name: '方形 1:1', width: 640, height: 640 },
  { name: '横版 4:3', width: 760, height: 570 },
]
export const fields = ['title','date','location','body'] as const
export const arrangements = ['均分','主图在左','主图在上']
export const steps = ['选择画布','选择背景','添加照片（可跳过）','选择照片布局','选择文字框和位置','确认排版']
