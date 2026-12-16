import { create } from 'zustand';

export type DialogRequest =
  | {
      mode: 'confirm';
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      danger?: boolean;
      resolve: (ok: boolean) => void;
    }
  | {
      mode: 'prompt';
      title: string;
      message?: string;
      defaultValue?: string;
      placeholder?: string;
      confirmLabel?: string;
      cancelLabel?: string;
      resolve: (value: string | null) => void;
    }
  | {
      mode: 'group-card';
      count: number;
      defaultTitle?: string;
      resolve: (result: { title: string; hideHeader: boolean } | null) => void;
    };

interface DialogStoreState {
  current: DialogRequest | null;
  confirm: (opts: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  prompt: (opts: {
    title: string;
    message?: string;
    defaultValue?: string;
    placeholder?: string;
    confirmLabel?: string;
    cancelLabel?: string;
  }) => Promise<string | null>;
  groupCard: (opts: {
    count: number;
    defaultTitle?: string;
  }) => Promise<{ title: string; hideHeader: boolean } | null>;
  dismiss: () => void;
}

export const useDialogStore = create<DialogStoreState>((set, get) => ({
  current: null,

  confirm: (opts) =>
    new Promise<boolean>((resolve) => {
      const prev = get().current;
      if (prev) {
        if (prev.mode === 'confirm') prev.resolve(false);
        else prev.resolve(null);
      }
      set({
        current: {
          mode: 'confirm',
          ...opts,
          resolve: (ok) => {
            set({ current: null });
            resolve(ok);
          },
        },
      });
    }),

  prompt: (opts) =>
    new Promise<string | null>((resolve) => {
      const prev = get().current;
      if (prev) {
        if (prev.mode === 'confirm') prev.resolve(false);
        else prev.resolve(null);
      }
      set({
        current: {
          mode: 'prompt',
          ...opts,
          resolve: (val) => {
            set({ current: null });
            resolve(val);
          },
        },
      });
    }),

  groupCard: (opts) =>
    new Promise<{ title: string; hideHeader: boolean } | null>((resolve) => {
      const prev = get().current;
      if (prev) {
        if (prev.mode === 'confirm') prev.resolve(false);
        else prev.resolve(null);
      }
      set({
        current: {
          mode: 'group-card',
          ...opts,
          resolve: (val) => {
            set({ current: null });
            resolve(val);
          },
        },
      });
    }),

  dismiss: () => {
    const cur = get().current;
    if (!cur) return;
    if (cur.mode === 'confirm') cur.resolve(false);
    else cur.resolve(null);
  },
}));
