import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthScreen } from '../components/AuthScreen';
import { PasswordVaultView } from '../components/PasswordVaultView';
import { ChatStream } from '../components/ChatStream';
import { Sidebar } from '../components/Sidebar';
import { StorageLibraryView } from '../components/StorageLibraryView';
import { computeStorageBreakdown } from '../services/storageStats';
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

  it('renders channel name, 2 separate attach buttons, persistent 7-tab strip, and search input on toggle', () => {
    render(<ChatStream {...baseProps} />);

    expect(screen.getByRole('heading', { name: 'Chung' })).toBeTruthy();
    expect(screen.getByLabelText('Gửi Ảnh hoặc Video')).toBeTruthy();
    expect(screen.getByLabelText('Gửi File')).toBeTruthy();

    for (const label of ['Tất cả', 'Ảnh', 'Video', 'File', 'Link', 'Văn bản', 'Khác']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'Ảnh/Video' })).toBeNull();
    expect(screen.queryByPlaceholderText('Tìm tin nhắn hoặc tên file...')).toBeNull();

    fireEvent.click(screen.getByLabelText('Tìm kiếm và lọc'));
    expect(screen.getByPlaceholderText('Tìm tin nhắn hoặc tên file...')).toBeTruthy();
  });

  it('filters File strictly without images and renders image-only frameless', () => {
    const richMessages: ChatMessage[] = [
      {
        id: 'm-img',
        channelId: 'chung',
        text: '',
        createdAt: '2026-12-19T10:00:00.000Z',
        attachment: {
          driveFileId: 'd-img',
          name: '1000015626.png',
          mimeType: 'application/octet-stream',
          size: 27545,
        },
      },
      {
        id: 'm-doc',
        channelId: 'chung',
        text: '',
        createdAt: '2026-12-19T10:01:00.000Z',
        attachment: {
          driveFileId: 'd-doc',
          name: 'BM01.docx',
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: 159000,
        },
      },
      {
        id: 'm-link',
        channelId: 'chung',
        text: 'Docs https://example.com/guide',
        createdAt: '2026-12-19T10:02:00.000Z',
      },
      {
        id: 'm-text',
        channelId: 'chung',
        text: 'Plain reminder',
        createdAt: '2026-12-19T10:03:00.000Z',
      },
    ];

    render(<ChatStream {...baseProps} messages={richMessages} />);

    // Image-only should not render the compact file card label
    expect(screen.queryByText('1000015626.png')).toBeNull();
    expect(screen.getByText('Đang tải ảnh...')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'File' }));
    expect(screen.getByText('BM01.docx')).toBeTruthy();
    expect(screen.queryByText('Đang tải ảnh...')).toBeNull();
    expect(screen.queryByText('Plain reminder')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Ảnh' }));
    expect(screen.getByText('Đang tải ảnh...')).toBeTruthy();
    expect(screen.queryByText('BM01.docx')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    expect(screen.getByText('https://example.com/guide')).toBeTruthy();
    expect(screen.queryByText('Plain reminder')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Văn bản' }));
    expect(screen.getByText('Plain reminder')).toBeTruthy();
    expect(screen.queryByText('https://example.com/guide')).toBeNull();
  });

  it('opens Telegram-style right-click context menu on messages and dispatches actions', async () => {
    const onTogglePin = vi.fn().mockResolvedValue(undefined);
    const onDeleteMessage = vi.fn().mockResolvedValue(undefined);
    const imgAndText: ChatMessage[] = [
      ...sampleMessages,
      {
        id: 'm-img',
        channelId: 'chung',
        text: '',
        createdAt: '2026-12-19T10:10:00.000Z',
        attachment: {
          driveFileId: 'd-img',
          name: 'shot.png',
          mimeType: 'image/png',
          size: 4096,
        },
      },
    ];

    render(
      <ChatStream
        {...baseProps}
        messages={imgAndText}
        onTogglePin={onTogglePin}
        onDeleteMessage={onDeleteMessage}
      />,
    );

    fireEvent.contextMenu(screen.getByText(/Deploy checklist/));
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Sao chép' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Sao chép ảnh' })).toBeNull();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Ghim' }));
    await waitFor(() => {
      expect(onTogglePin).toHaveBeenCalledWith('m1');
    });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.contextMenu(screen.getByText('Đang tải ảnh...'));
    expect(screen.getByRole('menuitem', { name: 'Xem trước' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Sao chép ảnh' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Tải xuống' })).toBeTruthy();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.contextMenu(screen.getByText(/Grocery list/));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Xóa' }));
    await waitFor(() => {
      expect(onDeleteMessage).toHaveBeenCalledWith(expect.objectContaining({ id: 'm2' }));
    });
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
    expect(screen.queryByLabelText('Dữ liệu #Riêng tư')).toBeNull();
  });

  it('opens per-channel storage view from header button, scopes to current channel, and returns to chat', () => {
    const multiChannelMsgs: ChatMessage[] = [
      {
        id: 'c1',
        channelId: 'chung',
        text: '',
        createdAt: '2026-12-19T10:00:00.000Z',
        attachment: { driveFileId: 'd1', name: 'local.pdf', mimeType: 'application/pdf', size: 2048 },
      },
      {
        id: 'c2',
        channelId: 'other-channel',
        text: '',
        createdAt: '2026-12-19T10:05:00.000Z',
        attachment: { driveFileId: 'd2', name: 'foreign.pdf', mimeType: 'application/pdf', size: 8192 },
      },
    ];

    render(<ChatStream {...baseProps} messages={multiChannelMsgs} />);

    fireEvent.click(screen.getByLabelText('Dữ liệu #Chung'));
    expect(screen.getByRole('heading', { name: 'Dữ liệu #Chung' })).toBeTruthy();
    expect(screen.getAllByText('2.0 KB').length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole('button', { name: 'Xem và dọn dẹp' }));
    expect(screen.getByRole('heading', { name: 'Dọn dẹp #Chung' })).toBeTruthy();
    expect(screen.getByText('local.pdf')).toBeTruthy();
    expect(screen.queryByText('foreign.pdf')).toBeNull();

    fireEvent.click(screen.getByLabelText('Quay lại thống kê'));
    fireEvent.click(screen.getByLabelText('Quay lại'));
    expect(screen.getByRole('heading', { name: 'Chung' })).toBeTruthy();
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

  it('renders channels, Kho Mật Khẩu, quota meter & read-only My Cloud row, and triggers createChannel', async () => {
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
        myCloudBytes={2048}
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
    expect(screen.getByText('My Cloud:')).toBeTruthy();
    expect(screen.getByText('2.0 KB')).toBeTruthy();
    expect(screen.getByText('224 B')).toBeTruthy();
    expect(screen.getByText('Còn trống · 100%:')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /My Cloud/i })).toBeNull();
    expect(onCloseMobile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Tạo kênh mới'));
    const nameInput = screen.getByPlaceholderText('Tên kênh mới...');
    fireEvent.change(nameInput, { target: { value: 'Dự án' } });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo' }));

    await waitFor(() => {
      expect(onCreateChannel).toHaveBeenCalledWith('Dự án', false);
    });
  });
});

describe('StorageLibraryView', () => {
  const messages: ChatMessage[] = [
    {
      id: 's1',
      channelId: 'c1',
      text: '',
      createdAt: '2026-12-17T10:00:00.000Z',
      attachment: { driveFileId: 'f1', name: 'video.mp4', mimeType: 'video/mp4', size: 5000 },
    },
    {
      id: 's2',
      channelId: 'c1',
      text: '',
      createdAt: '2026-12-18T10:00:00.000Z',
      attachment: { driveFileId: 'f2', name: 'notes.pdf', mimeType: 'application/pdf', size: 3000 },
    },
    {
      id: 's3',
      channelId: 'c1',
      text: '',
      createdAt: '2026-12-19T10:00:00.000Z',
      attachment: { driveFileId: 'f3', name: 'pic.png', mimeType: 'image/png', size: 1000 },
    },
  ];

  it('shows per-channel breakdown, sorts heaviest-first without #channel prefix, and confirms bulk delete', async () => {
    const onDeleteMessages = vi.fn().mockResolvedValue(undefined);
    const breakdown = computeStorageBreakdown(messages);

    render(
      <StorageLibraryView
        messages={messages}
        channelName="Chung"
        breakdown={breakdown}
        onOpenMobileMenu={vi.fn()}
        onBackToChat={vi.fn()}
        onPreviewAttachment={vi.fn()}
        onDeleteMessages={onDeleteMessages}
      />,
    );

    expect(screen.getAllByText('Dữ liệu #Chung').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('8.8 KB')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Xem và dọn dẹp' }));
    expect(screen.getByRole('heading', { name: 'Dọn dẹp #Chung' })).toBeTruthy();
    expect(screen.queryByText(/#Chung ·/)).toBeNull();
    expect(screen.getByText(/4\.9 KB ·/)).toBeTruthy();

    const checkboxes = screen.getAllByLabelText(/^Chọn (video\.mp4|notes\.pdf|pic\.png)$/);
    expect(checkboxes.map((el) => el.getAttribute('aria-label'))).toEqual([
      'Chọn video.mp4',
      'Chọn notes.pdf',
      'Chọn pic.png',
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Đổi thứ tự sắp xếp' }));
    const newestCheckboxes = screen.getAllByLabelText(/^Chọn (video\.mp4|notes\.pdf|pic\.png)$/);
    expect(newestCheckboxes.map((el) => el.getAttribute('aria-label'))).toEqual([
      'Chọn pic.png',
      'Chọn notes.pdf',
      'Chọn video.mp4',
    ]);

    fireEvent.click(screen.getByLabelText('Chọn video.mp4'));
    fireEvent.click(screen.getByLabelText('Chọn pic.png'));
    expect(screen.getByText('Đã chọn · 2 mục · 5.9 KB')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Xóa đã chọn' }));
    expect(screen.getByText('Xóa vĩnh viễn khỏi Drive?')).toBeTruthy();
    expect(onDeleteMessages).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận xóa' }));
    await waitFor(() => {
      expect(onDeleteMessages).toHaveBeenCalledTimes(1);
    });
    expect(onDeleteMessages.mock.calls[0][0].map((m: ChatMessage) => m.id)).toEqual(['s1', 's3']);
  });
});
