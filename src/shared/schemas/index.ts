import { z } from 'zod';

// AppConfig Schema
export const AppConfigSchema = z.object({
  version: z.number().int().positive(),
  window: z.object({
    x: z.number(),
    y: z.number(),
    displayId: z.number().int(),
    scale: z.number().min(0.5).max(2.0),
    locked: z.boolean(),
    edge: z.enum(['left', 'right', 'top', 'bottom']).nullable().default(null),
  }),
  settings: z.object({
    alwaysOnTop: z.boolean(),
    edgeSnap: z.boolean(),
    autoHideFullscreen: z.boolean(),
    eyeTracking: z.boolean(),
    soundEnabled: z.boolean(),
    volume: z.number().min(0).max(1),
    petSize: z.number().min(0.5).max(2.0),
    interactionFrequency: z.number().min(1).max(10),
  }),
  state: z.object({
    muted: z.boolean(),
    paused: z.boolean(),
    hidden: z.boolean().default(false),
    suspended: z.boolean().default(false),
    lastNormalState: z.string(),
    lastExitNormal: z.boolean(),
  }),
});

// IPC Payload Schemas
export const DragStartPayloadSchema = z.object({
  x: z.number(),
  y: z.number(),
});

export const DragMovePayloadSchema = z.object({
  dx: z.number(),
  dy: z.number(),
});

export const SetLockedPayloadSchema = z.object({
  locked: z.boolean(),
});

export const SetScalePayloadSchema = z.object({
  scale: z.number().min(0.5).max(2.0),
});

export const ConfigSetPayloadSchema = AppConfigSchema.deepPartial();

export type AppConfigPartial = z.infer<typeof ConfigSetPayloadSchema>;

export const SetClickThroughPayloadSchema = z.object({
  ignore: z.boolean(),
});

// 只接受文件名；真正的路径由主进程按白名单解析，渲染进程无法指定任意路径
export const SpriteMaskRequestSchema = z.object({
  file: z.string().regex(/^[a-z]+\.png$/),
});

export const DialogueCategorySchema = z.enum([
  'daily',
  'coding',
  'tired',
  'greeting',
  'idle',
  'interaction',
  'system',
]);

const TimeStringSchema = z.string().regex(/^\d{2}:\d{2}$/);

export const DialogueSchema = z.object({
  id: z.string().min(1),
  category: DialogueCategorySchema,
  text: z.string().min(1).max(80),
  weight: z.number().min(0).max(100),
  cooldown: z.number().min(0),
  timeRange: z.tuple([TimeStringSchema, TimeStringSchema]),
  allowedStates: z.array(z.string()),
  sound: z.enum(['notification']).nullable(),
  enabled: z.boolean(),
});

export const DialogueLibrarySchema = z.object({
  version: z.number().int().positive(),
  dialogues: z.array(DialogueSchema),
});
