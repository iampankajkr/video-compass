import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProviderSetup } from './ProviderSetup';

describe('ProviderSetup', () => {
  it('connects with labelled controls and clears the key after success', async () => {
    const user = userEvent.setup();
    const requestPermission = vi.fn().mockResolvedValue(true);
    const connect = vi.fn().mockResolvedValue({ ok: true });
    render(<ProviderSetup requestPermission={requestPermission} connect={connect} />);

    await user.click(screen.getByRole('radio', { name: /OpenAI/ }));
    await user.click(screen.getByRole('radio', { name: /Gemini/ }));
    await user.click(screen.getByText('Change model'));
    await user.clear(screen.getByLabelText('Model'));
    await user.type(screen.getByLabelText('Model'), 'gemini-test');
    const key = screen.getByLabelText('API key');
    expect(key).toHaveAttribute('type', 'password');
    await user.type(key, 'private-key');
    await user.click(screen.getByRole('button', { name: 'Connect' }));

    expect(requestPermission).toHaveBeenCalledWith('gemini');
    expect(connect).toHaveBeenCalledWith({
      provider: 'gemini',
      model: 'gemini-test',
      apiKey: 'private-key',
      remember: false,
    });
    expect(key).toHaveValue('');
    expect(document.body).not.toHaveTextContent('private-key');
  });

  it('reports permission denial without attempting a connection', async () => {
    const user = userEvent.setup();
    const connect = vi.fn();
    render(
      <ProviderSetup requestPermission={vi.fn().mockResolvedValue(false)} connect={connect} />,
    );
    await user.type(screen.getByLabelText('API key'), 'private-key');
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    expect(connect).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('permission');
  });

  it('shows a storage warning when remember-key opt-in is selected', async () => {
    const user = userEvent.setup();
    render(<ProviderSetup requestPermission={vi.fn()} connect={vi.fn()} />);
    await user.click(screen.getByLabelText('Remember my key on this computer'));
    expect(screen.getByText(/saved in Chrome without encryption/i)).toBeVisible();
  });

  it('announces invalid credentials and restores the button', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const connect = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: false, error: { message: 'The key was rejected.' } });
        }),
    );
    render(<ProviderSetup requestPermission={vi.fn().mockResolvedValue(true)} connect={connect} />);
    await user.type(screen.getByLabelText('API key'), 'bad-key');
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.getByRole('button', { name: 'Checking your key…' })).toBeDisabled();
    release();
    expect(await screen.findByRole('alert')).toHaveTextContent('The key was rejected.');
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled();
  });
});
