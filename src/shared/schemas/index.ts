import { z } from 'zod';
import { PET_STATES } from '../types/pet-state.js';

export const PetStateSchema = z.enum(PET_STATES);
export const SideHideSideSchema = z.enum(['left', 'right', 'top']);
export const FacingDirectionSchema = z.enum(['left', 'right', 'front']);

// AppConfig Schema（所有新增字段均带 default，确保旧 config.json 向后兼容）
export const AppConfigSchema = z.object({
  version: z.number().int().positive(),
  window: z.object({
    x: z.number(),
    y: z.number(),
    displayId: z.number().int(),
    scale: z.number().min(0.5).max(2.0),
    locked: z.boolean(),
    edge: z.enum(['left', 'right', 'top', 'bottom']).nullable().default(null),
    sideHidden: SideHideSideSchema.nullable().default(null),
    facing: FacingDirectionSchema.default('front'),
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
    autoWalk: z.boolean().default(true),
    sideHideOnEdge: z.boolean().default(true),
    walkCrossDisplay: z.boolean().default(false),
    autoRandomActions: z.boolean().default(true),
    keyboardFollow: z.boolean().default(true),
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

export const ConfigResetPayloadSchema = z
  .object({
    resetPosition: z.boolean().default(false),
  })
  .optional();

export const SetClickThroughPayloadSchema = z.object({
  ignore: z.boolean(),
});

// 只接受安全文件名；真正的路径由主进程按白名单解析，渲染进程无法指定任意路径
export const SpriteMaskRequestSchema = z.object({
  file: z.string().regex(/^[a-z0-9_-]+\.png$/),
});

export const WindowMoveStepPayloadSchema = z.object({
  dx: z.number().finite().min(-64).max(64),
  dy: z.number().finite().min(-64).max(64).default(0),
  mode: z.enum(['workAreaBottom', 'free']).default('workAreaBottom'),
  allowCrossDisplay: z.boolean().optional(),
});

export const SetSideHidePayloadSchema = z.object({
  action: z.enum(['enter', 'peek', 'reveal', 'toggle']),
  side: SideHideSideSchema.optional(),
  animate: z.boolean().default(true),
});

export const TriggerStatePayloadSchema = z.object({
  state: PetStateSchema,
});

export const KeyboardInputEventSchema = z.object({
  key: z.string().min(1).max(16),
  code: z.string().min(1).max(32),
  hand: z.enum(['left', 'right']),
  row: z.number().int().min(0).max(4),
  colNorm: z.number().min(0).max(1),
  ts: z.number().finite(),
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
  allowedStates: z.array(PetStateSchema),
  sound: z.enum(['notification']).nullable(),
  enabled: z.boolean(),
});

export const DialogueLibrarySchema = z.object({
  version: z.number().int().positive(),
  dialogues: z.array(DialogueSchema),
});
