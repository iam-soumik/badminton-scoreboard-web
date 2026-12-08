import { configureStore } from '@reduxjs/toolkit'
import gameReducer from './gameSlice'

const listeners = new Set();
export function subscribeGameMutations(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const captureMutation = ({ getState }) => next => action => {
  const before = getState().game;
  const result = next(action);
  const after = getState().game;
  if (before !== after && action.type?.startsWith("game/") &&
      !["game/reset", "game/loadFullState", "game/setFullState"].includes(action.type)) {
    for (const listener of listeners) listener(after, before, action);
  }
  return result;
};
export const store = configureStore({
  reducer: { game: gameReducer },
  middleware: getDefault => getDefault().concat(captureMutation),
})
