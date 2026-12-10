import type { DashboardApi } from './api';
import type { ClientState, FleetClient } from './fleet-client';

export type Session = {
  api: DashboardApi; client: FleetClient; state: ClientState; now: number; demo: boolean;
  notify: (message: string) => void;
};
