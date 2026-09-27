import { Panel } from '../../src/ui/Panel';
import { usePanelController } from '../../src/ui/hooks/usePanelController';

export function App() {
  return <Panel controller={usePanelController()} />;
}
