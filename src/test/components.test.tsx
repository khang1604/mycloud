import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthScreen } from '../components/AuthScreen';
import { PasswordVaultView } from '../components/PasswordVaultView';
import { ChatStream } from '../components/ChatStream';
import { Sidebar } from '../components/Sidebar';
import type { Channel, ChatMessage, PasswordEntry, UserProfile } from '../types/mycloud';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('AuthScreen', () => {
  it('renders single keep-signed-in checkbox (uncheck = guest mode) and calls onSignIn', async () => {
    const onSignIn = vi.fn().mockResolvedValue(undefined);
    render(
      <AuthScreen
        initialClientId=""
        isLoading={false}
        error={null}
        onSignIn={onSignIn}
      />,
    );

    expect(screen.getByText('MyCloud')).toBeTruthy();

    const clientIdInput = screen.getByLabelText('Google OAuth Client ID') as HTMLInputElement;
    const rememberCheckbox = screen.getByLabelText(/Duy trì đăng nhập/i) as HTMLInputElement;
    const submitBtn = screen.getByRole('button', { name: 'Đăng nhập với Google' });

    expect(rememberCheckbox.checked).toBe(true);

    fireEvent.change(clientIdInput, {
      target: { value: '123456.apps.googleusercontent.com' },
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSignIn).toHaveBeenCalledWith('123456.apps.googleusercontent.com', false, true);
    });

    fireEvent.click(rememberCheckbox);
    expect(rememberCheckbox.checked).toBe(false);

    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSignIn).toHaveBeenCalledWith('123456.apps.googleusercontent.com', true, false);
    });
  });

  it('shows Continue with saved email button and Privacy Policy link', () => {
    render(
      <AuthScreen
        initialClientId="cid"
        savedEmail="user@gmail.com"
        isLoading={false}
        error={null}
        onSignIn={vi.fn().mockResolvedValue(undefined)}
      />,
    );
    expect(screen.getByRole('button', { name: 'Tiếp tục với user@gmail.com' })).toBeTruthy();
    expect(screen.queryByText('Đổi Google Client ID')).toBeNull();
    const privacyLink = screen.getByRole('link', { name: 'Chính sách quyền riêng tư' });
    expect(privacyLink.getAttribute('href')).toBe('/privacy');
  });
});

describe('PasswordVaultView', () => {
  const samplePasswords: PasswordEntry[] = [
    {
      id: 'p1',
      title: 'GitHub',
      username: 'dev@example.com',
      password: 'super-secret-password',
      url: 'https://github.com',
      notes: 'work',
      updatedAt: '2026-12-16T00:00:00.000Z',
    },
    {
      id: 'p2',
      title: 'Google',
      username: 'user@gmail.com',
      password: 'another-password-123',
      updatedAt: '2026-12-16T00:00:00.000Z',
    },
  ];

  const baseProps = {
    passwords: samplePasswords,
    hasVaultOnDrive: true,
    isUnlocked: true,
    loading: false,
    error: null,
    onOpenMobileMenu: vi.fn(),
    onSetup: vi.fn().mockResolvedValue(undefined),
    onUnlock: vi.fn().mockResolvedValue(undefined),
    onLock: vi.fn(),
    onAdd: vi.fn().mockResolvedValue(undefined),
    onUpdate: vi.fn().mockResolvedValue(undefined),
    onDelete: vi.fn().mockResolvedValue(undefined),
  };

  it('renders setup gate when hasVaultOnDrive=false and validates password >= 8 chars & match', async () => {
    const onSetup = vi.fn().mockResolvedValue(undefined);
    render(
      <PasswordVaultView
        {...baseProps}
        passwords={[]}
        hasVaultOnDrive={false}
        isUnlocked={false}
        onSetup={onSetup}
      />,
    );

    expect(
      screen.getByText('Tạo Master Password lần đầu (không thể khôi phục nếu quên)'),
    ).toBeTruthy();

    const pwInput = screen.getByPlaceholderText('Master Password...');
    const confirmInput = screen.getByPlaceholderText('Nhập lại Master Password...');
    const submitBtn = screen.getByRole('button', { name: 'Tạo Kho Bảo Mật' });

    fireEvent.change(pwInput, { target: { value: 'short' } });
    fireEvent.change(confirmInput, { target: { value: 'short' } });
    fireEvent.click(submitBtn);
    expect(screen.getByText('Master Password cần ít nhất 8 ký tự')).toBeTruthy();
    expect(onSetup).not.toHaveBeenCalled();

    fireEvent.change(pwInput, { target: { value: 'password123' } });
    fireEvent.change(confirmInput, { target: { value: 'password456' } });
    fireEvent.click(submitBtn);
    expect(screen.getByText('Hai mật khẩu không khớp')).toBeTruthy();
    expect(onSetup).not.toHaveBeenCalled();

    fireEvent.change(pwInput, { target: { value: 'validpassword123' } });
    fireEvent.change(confirmInput, { target: { value: 'validpassword123' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSetup).toHaveBeenCalledWith('validpassword123');
    });
  });

  it('renders password list when unlocked, filters by search, reveals masked password, and opens Add form', () => {
    render(<PasswordVaultView {...baseProps} />);

    expect(screen.getByText('GitHub')).toBeTruthy();
    expect(screen.getByText('Google')).toBeTruthy();
    expect(screen.queryByText('super-secret-password')).toBeNull();

    const searchInput = screen.getByPlaceholderText('Tìm dịch vụ, tài khoản, URL...');
    fireEvent.change(searchInput, { target: { value: 'github' } });
    expect(screen.getByText('GitHub')).toBeTruthy();
    expect(screen.queryByText('Google')).toBeNull();

    const revealBtn = screen.getByTitle('Hiện mật khẩu');
    fireEvent.click(revealBtn);
    expect(screen.getByText('super-secret-password')).toBeTruthy();

    const addBtn = screen.getByRole('button', { name: 'Thêm' });
    fireEvent.click(addBtn);
    expect(screen.getByText('Thêm mật khẩu mới')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lưu (Mã hóa lên Drive)' })).toBeTruthy();
  });
});

describe('ChatStream', () => {
  const openChannel: Channel = {
    id: 'chung',
    name: 'Chung',
    isLocked: false,
    createdAt: '2026-12-16T00:00:00.000Z',
  };

  const lockedChannel: Channel = {
    id: 'private',
    name: 'Riêng tư',
    isLocked: true,
    createdAt: '2026-12-16T00:00:00.000Z',
  };

  const sampleMessages: ChatMessage[] = [
    {
      id: 'm1',
      channelId: 'chung',
      text: 'Deploy checklist #work',
      createdAt: '2026-12-16T10:00:00.000Z',
      tags: ['#work'],
    },
    {
      id: 'm2',
      channelId: 'chung',
      text: 'Grocery list #personal',
      createdAt: '2026-12-16T10:05:00.000Z',
      tags: ['#personal'],
    },
  ];

  const baseProps = {
    channel: openChannel,
    messages: sampleMessages,
    uploadTasks: [],
    isVaultUnlocked: false,
    hasVaultOnDrive: true,
    vaultLoading: false,
    vaultError: null,
    masterPassword: null,
    getValidToken: vi.fn().mockResolvedValue('token'),
    onOpenMobileMenu: vi.fn(),
    onSetupVault: vi.fn().mockResolvedValue(undefined),
    onUnlockVault: vi.fn().mockResolvedValue(undefined),
    onSendMessage: vi.fn().mockResolvedValue(undefined),
    onUploadFile: vi.fn().mockResolvedValue(undefined),
    onTogglePin: vi.fn().mockResolvedValue(undefined),
    onDeleteMessage: vi.fn().mockResolvedValue(undefined),
    onToggleShare: vi.fn().mockResolvedValue(undefined),
    onPreviewAttachment: vi.fn(),
    onPauseUpload: vi.fn(),
    onResumeUpload: vi.fn(),
    onCancelUpload: vi.fn(),
  };

  it('renders channel name, 2 separate attach buttons, and reveals filter pills on search toggle', () => {
    render(<ChatStream {...baseProps} />);

    expect(screen.getByRole('heading', { name: 'Chung' })).toBeTruthy();
    expect(screen.getByLabelText('Gửi Ảnh hoặc Video')).toBeTruthy();
    expect(screen.getByLabelText('Gửi File')).toBeTruthy();

    expect(screen.queryByRole('button', { name: 'Ảnh/Video' })).toBeNull();
    fireEvent.click(screen.getByLabelText('Tìm kiếm và lọc'));

    expect(screen.getByRole('button', { name: 'Tất cả' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'File' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ảnh/Video' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Voice' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Link' })).toBeTruthy();
  });

  it('sends message on Enter and filters messages by #hashtag click', async () => {
    const onSendMessage = vi.fn().mockResolvedValue(undefined);
    render(<ChatStream {...baseProps} onSendMessage={onSendMessage} />);

    const composer = screen.getByPlaceholderText('Nhắn vào #Chung...');
    fireEvent.change(composer, { target: { value: 'New note #dev' } });
    fireEvent.keyDown(composer, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(onSendMessage).toHaveBeenCalledWith('New note #dev');
    });

    fireEvent.click(screen.getByRole('button', { name: '#work' }));
    expect(screen.getByText(/Deploy checklist/)).toBeTruthy();
    expect(screen.queryByText(/Grocery list/)).toBeNull();
  });

  it('shows Locked gate when channel.isLocked=true and isVaultUnlocked=false', () => {
    render(
      <ChatStream
        {...baseProps}
        channel={lockedChannel}
        isVaultUnlocked={false}
      />,
    );

    expect(screen.getByText('Mở khóa #Riêng tư')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Nhắn vào #Riêng tư...')).toBeNull();
  });
});

describe('Sidebar', () => {
  const channels: Channel[] = [
    { id: 'chung', name: 'Chung', isLocked: false, createdAt: '2026-12-16T00:00:00.000Z' },
    { id: 'work', name: 'Công việc', isLocked: true, createdAt: '2026-12-16T00:00:00.000Z' },
  ];

  const user: UserProfile = {
    email: 'tester@example.com',
    name: 'Tester',
  };

  it('renders channels, Kho Mật Khẩu, quota meter & breakdown, and triggers createChannel', async () => {
    const onCreateChannel = vi.fn().mockResolvedValue(undefined);
    const onRefreshQuota = vi.fn().mockResolvedValue(undefined);
    const onCloseMobile = vi.fn();

    render(
      <Sidebar
        channels={channels}
        activeView="chung"
        user={user}
        quota={{
          usage: 1024,
          limit: 1024 * 1024 * 1024,
          usageInDrive: 800,
          usageInDriveTrash: 224,
        }}
        isDark={true}
        isVaultUnlocked={false}
        isOpenMobile={false}
        onCloseMobile={onCloseMobile}
        onSelectView={vi.fn()}
        onCreateChannel={onCreateChannel}
        onToggleTheme={vi.fn()}
        onLockVault={vi.fn()}
        onSwitchAccount={vi.fn().mockResolvedValue(undefined)}
        onRefreshQuota={onRefreshQuota}
        onSignOut={vi.fn()}
      />,
    );

    expect(screen.getByText('Chung')).toBeTruthy();
    expect(screen.getByText('Công việc')).toBeTruthy();
    expect(screen.getByText('Kho Mật Khẩu')).toBeTruthy();
    expect(screen.getByText('1.0 KB / 1.0 GB')).toBeTruthy();

    fireEvent.click(screen.getByText('1.0 KB / 1.0 GB'));
    expect(onRefreshQuota).toHaveBeenCalledTimes(1);
    expect(screen.getByText('800 B')).toBeTruthy();
    expect(screen.getByText('224 B')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Tạo kênh mới'));
    const nameInput = screen.getByPlaceholderText('Tên kênh mới...');
    fireEvent.change(nameInput, { target: { value: 'Dự án' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo' }));

    await waitFor(() => {
      expect(onCreateChannel).toHaveBeenCalledWith('Dự án', false);
    });
  });
});
