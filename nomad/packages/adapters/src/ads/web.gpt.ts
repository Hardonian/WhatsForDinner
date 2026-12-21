import { createComponentLogger } from '@whats-for-dinner/utils';
// Google Publisher Tag (GPT) adapter for web

const logger = createComponentLogger('web-gpt-ts');
export interface GPTSlot {
  adUnitPath: string;
  size: [number, number] | Array<[number, number]>;
  divId: string;
}

export interface GPTConfig {
  publisherId: string;
  enableSingleRequest?: boolean;
  enableAsyncRendering?: boolean;
}

export class GPTManager {
  private initialized = false;
  private config: GPTConfig | null = null;
  private slots = new Map<string, GPTSlot>();

  initialize(config: GPTConfig): void {
    if (this.initialized) {
      return;
    }

    this.config = config;

    if (typeof window === 'undefined') {
      return;
    }

    // Load GPT script
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagservices.com/tag/js/gpt.js';
    document.head.appendChild(script);

    script.onload = () => {
      const gpt = window.googletag;
      if (gpt) {
        gpt.cmd.push(() => {
          gpt.pubads().enableSingleRequest(
            config.enableSingleRequest ?? true
          );
          gpt.pubads().enableAsyncRendering(
            config.enableAsyncRendering ?? true
          );
          gpt.enableServices();
        });
      }
    };

    this.initialized = true;
  }

  defineSlot(slot: GPTSlot): void {
    const gpt = typeof window === 'undefined' ? undefined : window.googletag;
    if (!gpt) {
      return;
    }

    this.slots.set(slot.divId, slot);

    gpt.cmd.push(() => {
      const gptSlot = gpt.defineSlot(slot.adUnitPath, slot.size, slot.divId);
      gptSlot?.addService(gpt.pubads());

      if (gptSlot) {
        // Set targeting if needed
        gptSlot.setTargeting('app', 'nomad');
      }
    });
  }

  display(divId: string): void {
    const gpt = typeof window === 'undefined' ? undefined : window.googletag;
    if (!gpt) {
      return;
    }

    const slot = this.slots.get(divId);
    if (!slot) {
      logger.warn(`Slot ${divId} not defined`);
      return;
    }

    gpt.cmd.push(() => {
      gpt.display(divId);
    });
  }

  refresh(divId?: string): void {
    const gpt = typeof window === 'undefined' ? undefined : window.googletag;
    if (!gpt) {
      return;
    }

    gpt.cmd.push(() => {
      if (divId) {
        const slot = this.slots.get(divId);
        if (slot) {
          gpt.pubads().refresh([gpt.pubads().getSlots().find(s => s.getSlotElementId() === divId)]);
        }
      } else {
        gpt.pubads().refresh();
      }
    });
  }

  destroySlot(divId: string): void {
    const gpt = typeof window === 'undefined' ? undefined : window.googletag;
    if (!gpt) {
      return;
    }

    gpt.cmd.push(() => {
      const slots = gpt.pubads().getSlots();
      const slot = slots.find((s) => s.getSlotElementId() === divId);
      if (slot) {
        gpt.destroySlots([slot]);
      }
    });

    this.slots.delete(divId);
  }
}

// Type augmentation for window.googletag
declare global {
  interface Window {
    googletag?: {
      cmd: Array<() => void>;
      pubads: () => {
        enableSingleRequest: (enable: boolean) => void;
        enableAsyncRendering: (enable: boolean) => void;
        enableServices: () => void;
        refresh: (slots?: unknown[]) => void;
        getSlots: () => Array<{ getSlotElementId: () => string }>;
      };
      enableServices: () => void;
      defineSlot: (path: string, size: [number, number] | Array<[number, number]>, divId: string) => { addService(service: unknown): void; setTargeting(key: string, value: string): void } | null;
      display: (divId: string) => void;
      destroySlots: (slots: unknown[]) => void;
    };
  }
}

export const gptManager = new GPTManager();
