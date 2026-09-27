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

    await user.selectOptions(screen.getByLabelText('AI provider'), 'gemini');
    await user.clear(screen.getByLabelText('Model'));
    await user.type(screen.getByLabelText('Model'), 'gemini-test');
    const key = screen.getByLabelText('API key');
    expect(key).toHaveAttribute('type', 'password');
    await user.type(key, 'private-key');
    await user.click(screen.getByRole('button', { name: 'Connect provider' }));

    expect(requestPermission).toHaveBeenCalledWith('gemini');
    expect(connect).toHaveBeenCalledWith({
      provider: 'gemini',
      model: 'gemini-test',
      apiKey: 'private-key',
      remember: false,
    });
    expect(screen.getByRole('status')).toHaveTextContent('Connected for this browser session');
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
    await user.click(screen.getByRole('button', { name: 'Connect provider' }));
    expect(connect).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('permission');
  });

  it('shows a storage warning when remember-key opt-in is selected', async () => {
    const user = userEvent.setup();
    render(<ProviderSetup requestPermission={vi.fn()} connect={vi.fn()} />);
    await user.click(screen.getByLabelText('Remember API key on this device'));
    expect(screen.getByText(/stored in Chrome extension storage/i)).toBeVisible();
    expect(screen.getByText(/not encrypted by Video Compass/i)).toBeVisible();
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
    await user.click(screen.getByRole('button', { name: 'Connect provider' }));
    expect(screen.getByRole('button', { name: 'Connecting…' })).toBeDisabled();
    release();
    expect(await screen.findByRole('alert')).toHaveTextContent('The key was rejected.');
    expect(screen.getByRole('button', { name: 'Connect provider' })).toBeEnabled();
  });
});
