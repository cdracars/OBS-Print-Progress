import { expect, it } from 'vitest';
import { DashboardApi } from './api';

it('calls the browser transport without an incompatible receiver and keeps upload parameters in simulation', async () => {
  const calls: URL[] = [];
  const transport = async function(this: unknown, input: RequestInfo | URL) {
    if (this !== undefined) throw new TypeError('Illegal invocation');
    calls.push(new URL(String(input)));
    return new Response(JSON.stringify({path:'cube.gcode'}), {status:200});
  };
  const api = new DashboardApi(true, transport);
  expect(await api.upload('ci-test', new File(['G28'], 'cube.gcode'))).toEqual({path:'cube.gcode'});
  expect(calls[0].searchParams.get('demo')).toBe('1');
  expect(calls[0].searchParams.get('name')).toBe('cube.gcode');
});
