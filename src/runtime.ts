import { invoke, isTauri } from '@tauri-apps/api/core';

export const native = isTauri();
export const preview = !native && new URLSearchParams(location.search).has('preview');
export async function host(action:string, payload:Record<string,unknown>={}) {
  if(native)return invoke(action,payload);
}
