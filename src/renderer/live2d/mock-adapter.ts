import type {
  ModelAdapter,
  MotionGroup,
  ExpressionName,
  AccessoryName,
  BodyDirection,
} from './model-adapter';

interface DrawState {
  eyeX: number;
  eyeY: number;
  bodyDirection: BodyDirection;
  expression: ExpressionName;
  accessories: Record<AccessoryName, boolean>;
  blinkPhase: number;
  breathPhase: number;
  legPhase: number;
  motionOffsetY: number;
  paused: boolean;
}

const BASE_W = 200;
const BASE_H = 240;

const COLOR = {
  hair: '#181820',
  face: '#f8dcbf',
  faceShadow: '#e6c6a6',
  glasses: '#1a1a24',
  eyeWhite: '#ffffff',
  pupil: '#3a1f10',
  hoodie: '#1e3a70',
  hoodieShadow: '#152a52',
  hoodString: '#f0f0f0',
  logoBlue: '#5ba4e5',
  logoOutline: '#ffffff',
  pants: '#1e2e56',
  shoeCanvas: '#233b6f',
  shoeWhite: '#f2f2f2',
  headphoneBand: '#1e3a70',
  headphoneCup: '#f2f2f2',
  laptopSilver: '#d8dce4',
  laptopLogo: '#5ba4e5',
  outline: '#0f1017',
};

export class MockModelAdapter implements ModelAdapter {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private lastBlinkAt = 0;
  private nextBlinkGap = 3000;
  private state: DrawState = {
    eyeX: 0,
    eyeY: 0,
    bodyDirection: 'front',
    expression: 'default',
    accessories: { glasses: true, headphone: false, laptop: false },
    blinkPhase: 0,
    breathPhase: 0,
    legPhase: 0,
    motionOffsetY: 0,
    paused: false,
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('[MockModelAdapter] 2d context unavailable');
    this.ctx = ctx;
  }

  async loadModel(): Promise<void> {
    this.startRenderLoop();
  }

  async playMotion(_group: MotionGroup, _index?: number): Promise<void> {
    return Promise.resolve();
  }

  setExpression(name: ExpressionName): void {
    this.state.expression = name;
  }

  setParameter(_id: string, _value: number): void {
    // Mock: parameters not mapped 1:1 to canvas drawing
  }

  setAccessoryVisible(name: AccessoryName, visible: boolean): void {
    this.state.accessories[name] = visible;
  }

  setEyeTracking(x: number, y: number): void {
    this.state.eyeX = Math.max(-1, Math.min(1, x));
    this.state.eyeY = Math.max(-1, Math.min(1, y));
  }

  setBodyDirection(direction: BodyDirection): void {
    this.state.bodyDirection = direction;
  }

  pause(): void {
    this.state.paused = true;
  }

  resume(): void {
    this.state.paused = false;
  }

  destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private startRenderLoop(): void {
    const loop = (t: number): void => {
      this.rafId = requestAnimationFrame(loop);
      if (this.state.paused) return;
      this.tickAnimations(t);
      this.resizeCanvasForDPR();
      this.render();
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private tickAnimations(t: number): void {
    this.state.breathPhase = (Math.sin(t / 1500) + 1) / 2;
    this.state.legPhase = Math.sin(t / 700);

    if (t - this.lastBlinkAt > this.nextBlinkGap) {
      this.lastBlinkAt = t;
      this.nextBlinkGap = 2500 + Math.random() * 2500;
    }
    const sinceBlink = t - this.lastBlinkAt;
    if (sinceBlink < 140) {
      this.state.blinkPhase = 1 - Math.abs(sinceBlink - 70) / 70;
    } else {
      this.state.blinkPhase = 0;
    }
  }

  private resizeCanvasForDPR(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const cssW = this.canvas.width / dpr;
    const cssH = this.canvas.height / dpr;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    const scale = Math.min(cssW / BASE_W, cssH / BASE_H) * 0.9;
    const drawW = BASE_W * scale;
    const drawH = BASE_H * scale;
    const offsetX = (cssW - drawW) / 2;
    const offsetY = (cssH - drawH) / 2 + this.state.breathPhase * 2 * scale;

    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offsetX, dpr * offsetY);

    if (this.state.bodyDirection === 'left') {
      ctx.translate(BASE_W, 0);
      ctx.scale(-1, 1);
    }

    this.drawLegs();
    this.drawBody();
    if (this.state.accessories.laptop) this.drawLaptop();
    this.drawHead();
    if (this.state.accessories.headphone) this.drawHeadphone();
    if (this.state.accessories.glasses) this.drawGlasses();
    this.drawEyes();
    this.drawMouth();
    this.drawEyebrows();
  }

  private drawHead(): void {
    const ctx = this.ctx;
    const cx = BASE_W / 2;
    const cy = 82;
    const r = 46;

    ctx.fillStyle = COLOR.hair;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 6, r + 8, r + 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLOR.face;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, r - 2, r - 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLOR.faceShadow;
    ctx.beginPath();
    ctx.ellipse(cx, cy + r - 12, r - 8, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLOR.hair;
    const spikes: Array<[number, number, number, number]> = [
      [cx - 34, cy - 30, 12, 22],
      [cx - 20, cy - 42, 10, 24],
      [cx - 8, cy - 46, 9, 22],
      [cx + 6, cy - 44, 10, 22],
      [cx + 20, cy - 38, 10, 22],
      [cx + 32, cy - 26, 12, 20],
    ];
    for (const [sx, sy, sw, sh] of spikes) {
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + sw / 2, sy - sh);
      ctx.lineTo(sx + sw, sy);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = COLOR.hair;
    ctx.beginPath();
    ctx.moveTo(cx - 40, cy - 4);
    ctx.quadraticCurveTo(cx - 20, cy - 28, cx, cy - 18);
    ctx.quadraticCurveTo(cx + 20, cy - 30, cx + 40, cy - 4);
    ctx.quadraticCurveTo(cx + 30, cy - 12, cx, cy - 8);
    ctx.quadraticCurveTo(cx - 30, cy - 12, cx - 40, cy - 4);
    ctx.closePath();
    ctx.fill();
  }

  private drawGlasses(): void {
    const ctx = this.ctx;
    const cy = 90;
    const lx = BASE_W / 2 - 15;
    const rx = BASE_W / 2 + 15;
    const w = 22;
    const h = 18;

    ctx.strokeStyle = COLOR.glasses;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';

    this.roundedRect(lx - w / 2, cy - h / 2, w, h, 5);
    ctx.stroke();
    this.roundedRect(rx - w / 2, cy - h / 2, w, h, 5);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(lx + w / 2, cy);
    ctx.lineTo(rx - w / 2, cy);
    ctx.stroke();
  }

  private drawEyes(): void {
    const ctx = this.ctx;
    const cy = 90;
    const lx = BASE_W / 2 - 15;
    const rx = BASE_W / 2 + 15;
    const eyeR = 6;

    const openness = 1 - this.state.blinkPhase;
    const sleepy = this.state.expression === 'sleepy' ? 0.4 : 1;
    const startled = this.state.expression === 'startled' ? 1.2 : 1;
    const ry = eyeR * openness * sleepy * startled;

    ctx.fillStyle = COLOR.eyeWhite;
    ctx.beginPath();
    ctx.ellipse(lx, cy, eyeR, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(rx, cy, eyeR, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    if (openness > 0.1) {
      const px = this.state.eyeX * 2.5;
      const py = this.state.eyeY * 1.8;
      ctx.fillStyle = COLOR.pupil;
      ctx.beginPath();
      ctx.arc(lx + px, cy + py, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx + px, cy + py, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(lx + px - 1, cy + py - 1, 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx + px - 1, cy + py - 1, 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawEyebrows(): void {
    const ctx = this.ctx;
    const cy = 76;
    const lx = BASE_W / 2 - 15;
    const rx = BASE_W / 2 + 15;

    ctx.strokeStyle = COLOR.hair;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';

    let lift = 0;
    if (this.state.expression === 'startled') lift = -3;
    if (this.state.expression === 'sleepy') lift = 2;

    ctx.beginPath();
    ctx.moveTo(lx - 5, cy + lift);
    ctx.lineTo(lx + 5, cy - 1 + lift);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(rx - 5, cy - 1 + lift);
    ctx.lineTo(rx + 5, cy + lift);
    ctx.stroke();
  }

  private drawMouth(): void {
    const ctx = this.ctx;
    const cx = BASE_W / 2;
    const cy = 108;

    ctx.strokeStyle = COLOR.outline;
    ctx.fillStyle = '#c26b6b';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';

    switch (this.state.expression) {
      case 'happy':
        ctx.beginPath();
        ctx.arc(cx, cy - 1, 4, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
        break;
      case 'sleepy':
      case 'startled': {
        const openY = this.state.expression === 'startled' ? 3 : 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 3, openY, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'typing':
        ctx.beginPath();
        ctx.moveTo(cx - 3, cy);
        ctx.lineTo(cx + 3, cy);
        ctx.stroke();
        break;
      default:
        ctx.beginPath();
        ctx.moveTo(cx - 3, cy);
        ctx.quadraticCurveTo(cx, cy + 2, cx + 3, cy);
        ctx.stroke();
    }
  }

  private drawBody(): void {
    const ctx = this.ctx;
    const cx = BASE_W / 2;
    const cy = 158;
    const w = 88;
    const h = 66;

    ctx.fillStyle = COLOR.hoodie;
    this.roundedRect(cx - w / 2, cy - h / 2, w, h, 12);
    ctx.fill();

    ctx.fillStyle = COLOR.hoodieShadow;
    ctx.fillRect(cx - w / 2, cy - h / 2 + h - 8, w, 8);

    ctx.fillStyle = '#ffffff';
    this.roundedRect(cx - 34, cy - h / 2 - 4, 68, 14, 8);
    ctx.fill();

    ctx.strokeStyle = COLOR.hoodString;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy - h / 2 + 4);
    ctx.lineTo(cx - 5, cy - h / 2 + 20);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 8, cy - h / 2 + 4);
    ctx.lineTo(cx + 5, cy - h / 2 + 20);
    ctx.stroke();

    ctx.fillStyle = COLOR.logoOutline;
    this.drawLogoText(cx, cy + 8, 'XXL', 18, 3.5);
    ctx.fillStyle = COLOR.logoBlue;
    this.drawLogoText(cx, cy + 8, 'XXL', 18, 0);
  }

  private drawLogoText(cx: number, cy: number, text: string, size: number, outline: number): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${size}px "Arial Black", sans-serif`;
    if (outline > 0) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = outline;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, cx, cy);
    } else {
      ctx.fillText(text, cx, cy);
    }
  }

  private drawLegs(): void {
    const ctx = this.ctx;
    const baseY = 200;
    const swing = this.state.legPhase * 4;

    ctx.fillStyle = COLOR.pants;
    ctx.save();
    ctx.translate(BASE_W / 2 - 14, baseY);
    ctx.rotate(swing * 0.02);
    this.roundedRect(-8, 0, 16, 26, 4);
    ctx.fill();
    ctx.fillStyle = COLOR.shoeCanvas;
    this.roundedRect(-10, 22, 20, 8, 3);
    ctx.fill();
    ctx.fillStyle = COLOR.shoeWhite;
    ctx.fillRect(-10, 28, 20, 2);
    ctx.restore();

    ctx.fillStyle = COLOR.pants;
    ctx.save();
    ctx.translate(BASE_W / 2 + 14, baseY);
    ctx.rotate(-swing * 0.02);
    this.roundedRect(-8, 0, 16, 26, 4);
    ctx.fill();
    ctx.fillStyle = COLOR.shoeCanvas;
    this.roundedRect(-10, 22, 20, 8, 3);
    ctx.fill();
    ctx.fillStyle = COLOR.shoeWhite;
    ctx.fillRect(-10, 28, 20, 2);
    ctx.restore();
  }

  private drawHeadphone(): void {
    const ctx = this.ctx;
    const cx = BASE_W / 2;
    const cy = 82;
    const bandR = 56;
    const cupX = 54;
    const cupY = cy + 4;

    ctx.strokeStyle = COLOR.headphoneBand;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, bandR, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();

    ctx.fillStyle = COLOR.headphoneBand;
    ctx.beginPath();
    ctx.ellipse(cx - cupX, cupY, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + cupX, cupY, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLOR.headphoneCup;
    ctx.beginPath();
    ctx.ellipse(cx - cupX, cupY, 6, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + cupX, cupY, 6, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx - cupX - 2, cupY - 3, 2, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx + cupX - 2, cupY - 3, 2, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawLaptop(): void {
    const ctx = this.ctx;
    const cx = BASE_W / 2;
    const cy = 178;

    ctx.fillStyle = COLOR.laptopSilver;
    this.roundedRect(cx - 34, cy - 18, 68, 22, 3);
    ctx.fill();
    ctx.fillStyle = '#2a2f3a';
    this.roundedRect(cx - 32, cy - 16, 64, 16, 2);
    ctx.fill();
    ctx.fillStyle = COLOR.laptopLogo;
    ctx.beginPath();
    ctx.arc(cx, cy - 8, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = COLOR.laptopSilver;
    this.roundedRect(cx - 38, cy + 4, 76, 4, 1);
    ctx.fill();
  }

  private roundedRect(x: number, y: number, w: number, h: number, r: number): void {
    const ctx = this.ctx;
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }
}
