import {useLayoutEffect} from 'react';
import type { Options } from './types';

export function useAppearance(options?:Partial<Options>){
  useLayoutEffect(()=>{
    const root=document.documentElement;
    root.dataset.theme=options?.theme??'system';
    root.classList.toggle('no-motion',options?.reduceMotion===true);
    root.classList.toggle('compact',options?.compact===true);
  },[options?.theme,options?.reduceMotion,options?.compact]);
}
