import { createContext, useContext } from 'react';

export const RoomSafetyContext = createContext<(() => void) | null>(null);
export const useRoomSafety = () => useContext(RoomSafetyContext);
