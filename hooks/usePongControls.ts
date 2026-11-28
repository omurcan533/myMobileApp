import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultPongControls, readPongControls, type PongControls } from '../lib/pongPresentation';
const KEY = 'pongControls';
export function usePongControls() {
  const [controls, setControls] = useState(defaultPongControls);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(KEY).then(value => { if(active)setControls(readPongControls(value)); })
      .catch(() => { if(active)setError(true); }).finally(() => { if(active)setLoaded(true); });
    return () => { active=false; };
  }, []);
  const change = (value: PongControls) => {
    if(!loaded)return;
    setControls(value);setError(false);
    writes.current = writes.current.then(() => AsyncStorage.setItem(KEY,JSON.stringify(value)))
      .catch(() => {setError(true);});
  };
  return { controls, loaded, error, change };
}
