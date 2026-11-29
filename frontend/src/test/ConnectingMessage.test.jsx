/**
 * Pruebas del aviso de conexión cuando el servidor tarda en arrancar.
 */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import ConnectingMessage, { SLOW_CONNECTION_MS } from '../components/ConnectingMessage.jsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('explica la demora solo si la conexión tarda', () => {
  render(<ConnectingMessage className="hint" />);
  expect(screen.getByText('Conectando con el servidor…')).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(SLOW_CONNECTION_MS - 1));
  expect(screen.queryByText(/puede estar arrancando/)).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByText(/El servidor puede estar arrancando/)).toBeInTheDocument();
});
