import { simulate } from './engine.js';
self.onmessage = ({ data }) => {
  try {
    const results = data.squads.map(squad => simulate({ squad, ...data.scenario }));
    self.postMessage({ requestId: data.requestId, results });
  } catch (error) {
    self.postMessage({ requestId: data.requestId, error: error.message });
  }
};
