import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DashboardApi } from './api';
import { FleetClient } from './fleet-client';
import { DisplayBoundary } from './components/ui';
import './styles.css';
import './readability.css';

const api = new DashboardApi(new URLSearchParams(window.location.search).get('demo') === '1');
const client = new FleetClient(signal => api.fleet(signal));
createRoot(document.getElementById('root')!).render(<StrictMode><DisplayBoundary><App api={api} client={client} /></DisplayBoundary></StrictMode>);
