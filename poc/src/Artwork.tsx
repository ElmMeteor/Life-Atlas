import { Layer, Group, Rect, Text, Image as CanvasImage } from 'react-konva'
import { focusOpacity } from './editorModel'
import type { EditorElement } from './editorModel'
import type { Palette } from './templateModel'

type Props = { width: number; height: number; palette: Palette; elements: EditorElement[]; focusId?: string | null }

// 模板预览与自由编辑共用渲染器，显示顺序及导出结果保持一致。
export function Artwork({ width, height, palette, elements, focusId = null }: Props) {
  return <>
    <Layer listening={false}><Rect width={width} height={height} fill={palette.bg} /></Layer>
    <Layer listening={false}>
      {elements.map(item => (
        <Group key={item.id} name="editable-element" opacity={focusOpacity(item.id, focusId)}
          x={item.x} y={item.y} offsetX={item.width / 2} offsetY={item.height / 2}
          scaleX={item.zoom} scaleY={item.zoom} rotation={item.rotation}>
          {item.kind === 'photo' ? <>
            {item.frame && <Rect x={-6} y={-6} width={item.width + 12} height={item.height + 12} fill="#ffffff" />}
            <CanvasImage image={item.image} width={item.width} height={item.height} />
          </> : <Text width={item.width} height={item.height} text={item.text}
            fontSize={item.fontSize ?? 26} fontStyle={item.fontStyle ?? 'normal'}
            align={item.align ?? 'left'} fontFamily="Arial, Microsoft YaHei, sans-serif"
            fill={item.color ?? palette.fg} wrap="char" verticalAlign="middle" ellipsis />}
        </Group>
      ))}
    </Layer>
  </>
}
