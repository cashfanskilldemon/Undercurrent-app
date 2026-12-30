/** 与后端 VO 一一对应的类型（undercurrent-api） */

export interface UserBrief {
  id: number;
  name: string;
  handle: string;
  hue: number;
  /** 头像图片路径 /avatars/{id}.jpg?t=xxx；null 表示色块占位 */
  avatar?: string | null;
  /** 主页背景图路径 /banners/{id}.jpg?t=xxx；null 表示无背景 */
  banner?: string | null;
  city?: string;
  role?: string;
  /** 个人简介：列表行与悬停卡第二行展示，替代原来的 @handle */
  bio?: string | null;
  verified?: boolean;
  followers?: number;
  /** 关注数：预览卡统计三列用，后端 UserProfileVO 有返回 */
  following?: number;
  /** 推荐关注接口返回 */
  followed?: boolean;
}

export interface TrackBrief {
  id: number;
  title: string;
  cover?: string | null;
  durationSec: number;
  bpm?: number | null;
}

export interface Attachment {
  kind: 'track' | 'plugin';
  trackId?: number;
  track?: TrackBrief | null;
}

export type PostVisibility = 'public' | 'followers' | 'mutual' | 'private' | 'blocked';
export type ReplyScope = 'anyone' | 'followers' | 'mutual' | 'following' | 'mentioned';

export interface PostItem {
  id: number;
  author: UserBrief;
  channel: string;
  /** 所属模块：home 主页动态 / discussion 讨论话题 */
  entryType?: 'home' | 'discussion';
  body: string;
  tags: string[];
  likes: number;
  reposts: number;
  repliesCount: number;
  pinned: boolean;
  attachment?: Attachment | null;
  /** 配图文件名，对应 api 模块拼出的 /img/xxx */
  image?: string | null;
  /** 全部配图（多图发帖），单图时与 image 同值 */
  images?: string[] | null;
  /** 全部视频（发帖带视频时），对应 /post-videos/xxx */
  videos?: string[] | null;
  quotedPost?: { id: number; authorName: string; authorHandle: string; body: string } | null;
  musicTrackId?: number | null;
  place?: string | null;
  pollId?: number | null;
  visibility?: PostVisibility;
  collaborators?: string[] | null;
  hiddenFrom?: string[] | null;
  aiLabel?: boolean;
  scheduledAt?: string | null;
  hideCounts?: boolean;
  commentsDisabled?: boolean;
  replyScope?: ReplyScope;
  replyBlockedReason?: string | null;
  altText?: string | null;
  createdAt: string;
  liked: boolean;
  saved: boolean;
  restricted?: boolean;
  authorMuted?: boolean;
}

export interface Reply {
  id: number;
  author: UserBrief;
  body: string;
  likes: number;
  createdAt: string;
  liked?: boolean;
  parentId?: number | null;
}

export interface PostDetail extends PostItem {
  replies: Reply[];
}

export interface SaveFolderItem {
  id: number;
  name: string;
  count: number;
  sortOrder?: number;
  createdAt?: string;
}

export interface SaveFoldersPayload {
  defaultCount: number;
  folders: SaveFolderItem[];
}

export interface CollectionItem {
  id: number;
  kind: 'album' | 'playlist';
  title: string;
  description?: string | null;
  cover?: string | null;
  visibility: 'public' | 'private';
  trackCount: number;
  totalDuration?: number;
  likesCount?: number;
  liked?: boolean;
  hasTrack?: boolean;
  covers?: string[];
  owner: UserBrief;
  createdAt?: string;
  tracks?: TrackItem[];
  likers?: UserBrief[];
  moreByOwner?: CollectionItem[];
}

export interface TrackItem {
  id: number;
  title: string;
  artist: UserBrief;
  genre?: string | null;
  bpm?: number | null;
  musicalKey?: string | null;
  duration: number;
  plays: number;
  likes: number;
  comments: number;
  cover?: string | null;
  audioPath?: string | null;
  audioName?: string | null;
  blurb?: string | null;
  lyrics?: string | null;
  tags: string[];
  spec?: Record<string, unknown> | null;
  createdAt?: string;
  releasedAt?: string;
  liked?: boolean;
}

export interface TrackComment {
  id: number;
  trackId: number;
  parentId?: number | null;
  user: UserBrief;
  atSec?: number | null;
  body: string;
  likesCount?: number;
  dislikesCount?: number;
  myReaction?: 'like' | 'dislike' | null;
  createdAt?: string;
}

export interface PluginItem {
  id: number;
  name: string;
  maker: UserBrief;
  category?: string | null;
  price: number;
  rating: number;
  reviews: number;
  downloads: number;
  formats: string[];
  os: string[];
  version?: string | null;
  size?: string | null;
  hue: number;
  knobs: number;
  tagline?: string | null;
  /** 封面图路径 /plugin-covers/xxx */
  cover?: string | null;
  /** 多张预览图路径（首图与 cover 一致） */
  covers?: string[];
  /** 插件包/安装包路径 /plugin-files/xxx */
  filePath?: string | null;
  /** 下载时展示的原始文件名 */
  fileName?: string | null;
  description?: string | null;
  updatedAt?: string | null;
}

export interface Channel {
  id: number;
  name: string;
  slug: string;
  sortOrder: number;
}

/** /api/meta 的 tags 是带发帖数的统计对象，不是字符串数组 */
export interface TagStat {
  tag: string;
  posts: number;
}

export interface Meta {
  genres: string[];
  channels: Channel[];
  categories: string[];
  tags: TagStat[];
}

export interface Paged<T> {
  list: T[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
}

/** 通知：type = like / reply / follow / system / repost / mention / poll / collection */
export interface NotificationItem {
  id: number;
  type: 'like' | 'reply' | 'follow' | 'system' | 'repost' | 'mention' | 'poll' | 'collection';
  actor?: UserBrief | null;
  body: string;
  href?: string | null;
  thumbUrl?: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  list: NotificationItem[];
  total: number;
  unreadCount: number;
}

/** 私信会话（与后端 ConversationVO 对应） */
export interface ConversationItem {
  id: number;
  peer: UserBrief;
  lastMessage?: string | null;
  lastSenderId?: number | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  iFollow?: boolean;
  peerFollowsMe?: boolean;
  mutualFollow?: boolean;
  /** 非互关且对方尚未回复时剩余可发条数（0..3），无限制时为 null */
  remainingFreeMessages?: number | null;
  /** 双方均开启在线状态且对方 5 分钟内活跃时为 true */
  peerOnline?: boolean | null;
}

/** 私信转发的帖子摘要 */
export interface PostBrief {
  id: number;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string | null;
  authorHue?: number | null;
  body: string;
  image?: string | null;
  channel?: string | null;
}

/** 私信消息（与后端 DirectMessageVO 对应） */
export interface DirectMessageItem {
  id: number;
  conversationId: number;
  senderId: number;
  content: string;
  msgType?: 'text' | 'image' | 'sticker' | 'track' | 'post';
  mediaUrl?: string | null;
  trackId?: number | null;
  track?: TrackBrief | null;
  trackArtist?: UserBrief | null;
  postId?: number | null;
  post?: PostBrief | null;
  read: boolean;
  createdAt: string;
}

/** 个人主页外部链接 */
export interface UserLink {
  id: number;
  url: string;
  title?: string | null;
}

export interface StoryItem {
  id: number;
  userId: number;
  title: string;
  mediaUrl: string;
  mediaKind: 'image' | 'video';
  caption?: string | null;
  createdAt: string;
  author?: UserBrief | null;
}

export interface CreateStoryPayload {
  title?: string;
  mediaUrl: string;
  mediaKind?: 'image' | 'video';
  caption?: string;
}

/** 发现页艺人卡片 / 用户资料 */
export interface UserProfile extends UserBrief {
  following?: number;
  followed?: boolean;
  blocked?: boolean;
  blockedMe?: boolean;
  tracks?: number;
  posts?: number;
  links?: UserLink[];
}

/** 引导第二步的艺人（来自 artist 表，带网易云抓的头像） */
export interface Artist {
  id: number;
  neteaseId?: number;
  name: string;
  alias?: string | null;
  /** 头像相对路径：/artists/2116.jpg，用 API_BASE 拼成完整地址 */
  avatar?: string | null;
  bio?: string | null;
  /** 所属流派分类，如 嘻哈 / 说唱 */
  category?: string | null;
  musicSize?: number;
  albumSize?: number;
}

/** POST /api/auth/login 出参 */
export interface LoginResult {
  token: string;
  expiresIn: number;
  user: UserProfile;
  /** true 表示还没走过注册引导，前端先跳 /onboarding */
  needsOnboarding?: boolean;
}

/** GET /api/onboarding 出参：可选项 + 已选内容 + 是否还需要引导 */
export interface GenreGroup {
  /** 分类名：嘻哈 / 说唱、低音 / 俱乐部 … */
  category: string;
  genres: string[];
}

export interface OnboardingData {
  needsOnboarding: boolean;
  genres: string[];
  /** 按分类分组的流派（宽屏泡泡云用） */
  genreGroups?: GenreGroup[];
  artists: Artist[];
  roles: string[];
  ageGroups: string[];
  genders?: string[];
  cities: string[];
  selectedGenres: string[];
  selectedArtistIds: number[];
  currentRole?: string | null;
  currentAgeGroup?: string | null;
  currentAge?: number | null;
  currentGender?: string | null;
  currentCity?: string | null;
}

/** POST /api/onboarding 入参 */
export interface OnboardingPayload {
  genres: string[];
  artistIds: number[];
  role?: string | null;
  age?: number | null;
  ageGroup?: string | null;
  gender?: string | null;
  city?: string | null;
  skipped?: boolean;
}

/** POST /api/auth/email-code、/sms-code 出参（devCode 仅开发环境返回） */
export interface CodeResult {
  sent: boolean;
  ttlMinutes: number;
  devCode?: string;
}

/** /api/search 聚合结果 */
export interface SearchResult {
  q: string;
  users: UserProfile[];
  tracks: TrackItem[];
  posts: PostItem[];
  plugins: PluginItem[];
  total: number;
}

/** 发帖入参 */
export interface CreatePostPayload {
  channel: string;
  /** 所属模块：home 主页动态（默认）/ discussion 讨论话题 */
  entryType?: 'home' | 'discussion';
  body: string;
  tags?: string[];
  image?: string;
  /** 全部配图（多图发帖），首图与 image 一致 */
  images?: string[];
  attachmentKind?: 'track' | 'plugin';
  attachmentTrackId?: number;
  quotedPostId?: number;
  musicTrackId?: number;
  place?: string;
  poll?: { durationH: number; options: string[] };
  /** 可见范围：public 公开 / followers 粉丝 / mutual 互关 / private 私密 / blocked 屏蔽 */
  visibility?: PostVisibility;
  /** 合作者用户 id */
  collaborators?: number[];
  /** 不可见名单：这些用户看不到这篇帖子 */
  hiddenFrom?: number[];
  aiLabel?: boolean;
  /** 定时发布时间（ISO 或 yyyy-MM-ddTHH:mm） */
  scheduledAt?: string;
  /** 隐藏这篇帖子的获赞数与浏览量 */
  hideCounts?: boolean;
  commentsDisabled?: boolean;
  replyScope?: ReplyScope;
  shareThreads?: boolean;
  autoThreads?: boolean;
  altText?: string;
}

/** 公共表情包 */
export interface Sticker {
  id: number;
  uploaderId: number;
  name: string | null;
  image: string;
  createdAt: string;
}

/** 投票详情 */
export interface PollDetail {
  id: number;
  postId: number;
  durationH: number;
  endsAt: string;
  hoursLeft: number;
  options: { id: number; label: string; votes: number }[];
  voted: boolean;
}

/** 上传作品入参 */
export interface CreateTrackPayload {
  title: string;
  genre?: string;
  bpm?: number;
  musicalKey?: string;
  blurb?: string;
  cover?: string;
  tags?: string[];
}
