import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  Globe,
  Handshake,
  Image as ImageIcon,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  PenLine,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  COLLAB_PURPOSES,
  COLLAB_PURPOSE_LABELS,
  COMMUNITY_CATEGORIES,
  COMMUNITY_CATEGORY_LABELS,
  COVER_THEMES,
  CREATIVE_ROLES,
  CREATIVE_ROLE_LABELS,
} from '../data/content';
import {
  createCommunityPost,
  creativeRoleToAccountType,
  deleteCommunityPost,
  downloadSubmissionFile,
  isAdminUser,
  polishPublicScriptDetails,
  respondToCollabRequest,
  sendCollabRequest,
  signOutCurrentUser,
  toggleFollowCreator,
  updateCreatorPublicProfile,
} from '../firebase';
import {
  CollabPurpose,
  CollabRequestRecord,
  CommunityPostCategory,
  CommunityPostRecord,
  CoverTheme,
  CreativeRole,
  CreatorFollowRecord,
  CreatorProfileRecord,
  Language,
  PipelineProject,
  PrivateSubmissionRecord,
  ProjectStatus,
  UserProfileRecord,
} from '../types';
import { compressImageFileToDataUrl, sanitizeExternalUrl } from '../utils/imageUtils';

export type OwnProfileTab = 'timeline' | 'about' | 'scripts' | 'connections' | 'settings';
export type OtherProfileTab = 'timeline' | 'scripts' | 'about' | 'connect';

interface CreatorProfileModalProps {
  open: boolean;
  targetUid: string | null;
  fallbackName?: string;
  initialConnectScript?: { id: string; title: string } | null;
  initialOwnTab?: OwnProfileTab;
  lang: Language;
  currentUser: User | null;
  userProfile: UserProfileRecord | null;
  allCreatorProfiles: CreatorProfileRecord[];
  allPublicScripts: PipelineProject[];
  myPrivateSubmissions: PrivateSubmissionRecord[];
  communityPosts: CommunityPostRecord[];
  myOutgoingFollows: CreatorFollowRecord[];
  myIncomingFollows: CreatorFollowRecord[];
  incomingCollabs: CollabRequestRecord[];
  outgoingCollabs: CollabRequestRecord[];
  onSelectProject: (project: PipelineProject) => void;
  onInspectCreator: (uid: string, fallbackName?: string) => void;
  onRequireSignIn: () => void;
  onOpenAdminPanel: () => void;
  onOpenCommunityForScript?: (scriptId: string) => void;
  onNavigateSubmit?: () => void;
  onUserProfileSynced: (updated: UserProfileRecord) => void;
  onClose: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatShortDate(iso: string | undefined, lang: Language): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(lang === Language.SI ? 'si-LK' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const CreatorProfileModal: React.FC<CreatorProfileModalProps> = ({
  open,
  targetUid,
  fallbackName,
  initialConnectScript,
  initialOwnTab = 'timeline',
  lang,
  currentUser,
  userProfile,
  allCreatorProfiles,
  allPublicScripts,
  myPrivateSubmissions,
  communityPosts,
  myOutgoingFollows,
  myIncomingFollows,
  incomingCollabs,
  outgoingCollabs,
  onSelectProject,
  onInspectCreator,
  onRequireSignIn,
  onOpenAdminPanel,
  onOpenCommunityForScript,
  onNavigateSubmit,
  onUserProfileSynced,
  onClose,
}) => {
  const isOwnProfile = Boolean(currentUser && targetUid && currentUser.uid === targetUid);
  const userIsAdmin = isAdminUser(currentUser);

  const [ownTab, setOwnTab] = useState<OwnProfileTab>(initialOwnTab);
  const [otherTab, setOtherTab] = useState<OtherProfileTab>('timeline');

  // Settings / Profile Editor State
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<CreativeRole>('Screenwriter');
  const [editHeadline, setEditHeadline] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editSpecialties, setEditSpecialties] = useState('');
  const [editPortfolioUrl, setEditPortfolioUrl] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState('');
  const [editCoverUrl, setEditCoverUrl] = useState('');
  const [editCoverTheme, setEditCoverTheme] = useState<CoverTheme>('midnight');
  const [editOpenCollab, setEditOpenCollab] = useState(true);
  const [editIsPublic, setEditIsPublic] = useState(true);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const [coverLoadError, setCoverLoadError] = useState(false);

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState('');

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  // Timeline Quick Post Composer State (Own Profile)
  const [postCategory, setPostCategory] =
    useState<CommunityPostCategory>('Production Update');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postLinkedScriptId, setPostLinkedScriptId] = useState('');
  const [postingBusy, setPostingBusy] = useState(false);
  const [postError, setPostError] = useState('');
  const [postSuccess, setPostSuccess] = useState(false);

  // Follow & Download State
  const [followBusy, setFollowBusy] = useState(false);
  const [downloadingScriptId, setDownloadingScriptId] = useState<string | null>(null);

  // Send Collaboration Inquiry Form State
  const [collabPurpose, setCollabPurpose] = useState<CollabPurpose>(
    'Story Option / Co-Production'
  );
  const [collabScriptId, setCollabScriptId] = useState('');
  const [collabMessage, setCollabMessage] = useState('');
  const [collabContact, setCollabContact] = useState('');
  const [sendingCollab, setSendingCollab] = useState(false);
  const [collabSentSuccess, setCollabSentSuccess] = useState(false);
  const [collabError, setCollabError] = useState('');

  // Reply to Incoming Collaboration State
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [respondingId, setRespondingId] = useState<string | null>(null);

  // Story Polish Editor State (for revising public Title, Logline & Synopsis)
  const [editingPolishId, setEditingPolishId] = useState<string | null>(null);
  const [polishTitle, setPolishTitle] = useState('');
  const [polishLogline, setPolishLogline] = useState('');
  const [polishSynopsis, setPolishSynopsis] = useState('');
  const [polishSaving, setPolishSaving] = useState(false);
  const [polishError, setPolishError] = useState('');
  const [polishSavedId, setPolishSavedId] = useState<string | null>(null);

  const targetProfile = useMemo(() => {
    if (!targetUid) return null;
    return allCreatorProfiles.find((p) => p.uid === targetUid) || null;
  }, [allCreatorProfiles, targetUid]);

  const myCreatorProfile = useMemo(() => {
    if (!currentUser) return null;
    return allCreatorProfiles.find((p) => p.uid === currentUser.uid) || null;
  }, [allCreatorProfiles, currentUser]);

  const creatorScripts = useMemo(() => {
    if (!targetUid) return [];
    return allPublicScripts.filter((s) => s.authorUid === targetUid);
  }, [allPublicScripts, targetUid]);

  const creatorPosts = useMemo(() => {
    if (!targetUid) return [];
    return communityPosts
      .filter((p) => p.authorUid === targetUid)
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }, [communityPosts, targetUid]);

  const isFollowingTarget = useMemo(() => {
    if (!currentUser || !targetUid) return false;
    return myOutgoingFollows.some((f) => f.followingUid === targetUid);
  }, [currentUser, myOutgoingFollows, targetUid]);

  const pendingIncomingCount = useMemo(() => {
    return incomingCollabs.filter((c) => c.status === 'Pending').length;
  }, [incomingCollabs]);

  const publicScriptsMap = useMemo(() => {
    const map = new Map<string, PipelineProject>();
    allPublicScripts.forEach((p) => map.set(p.id, p));
    return map;
  }, [allPublicScripts]);

  // Live header preview when editing inside Own Settings tab
  const isLiveSettingsPreview = isOwnProfile && ownTab === 'settings';

  const displayTitle = isLiveSettingsPreview && editName.trim().length >= 2
    ? editName.trim()
    : targetProfile?.displayName ||
      (isOwnProfile
        ? userProfile?.displayName || currentUser?.displayName || 'Creator'
        : fallbackName || creatorScripts[0]?.writer || 'Filmmaker');

  const displayRole: CreativeRole = isLiveSettingsPreview
    ? editRole
    : targetProfile?.creativeRole ||
      (isOwnProfile ? (userProfile?.creatorType as CreativeRole) || 'Screenwriter' : 'Screenwriter');

  const displayHeadline = isLiveSettingsPreview
    ? editHeadline
    : targetProfile?.headline || '';

  const displayLocation = isLiveSettingsPreview
    ? editLocation
    : targetProfile?.location || '';

  const displayOpenToCollab = isLiveSettingsPreview
    ? editOpenCollab
    : targetProfile?.openToCollab ?? true;

  const activeAvatarUrl = isLiveSettingsPreview
    ? editAvatarUrl
    : targetProfile?.avatarUrl || '';

  const activeCoverUrl = isLiveSettingsPreview
    ? editCoverUrl
    : targetProfile?.coverUrl || '';

  const activeCoverThemeId: CoverTheme = isLiveSettingsPreview
    ? editCoverTheme
    : targetProfile?.coverTheme || 'midnight';

  const activeCoverTheme =
    COVER_THEMES.find((t) => t.id === activeCoverThemeId) || COVER_THEMES[0];

  const activePortfolioUrl = sanitizeExternalUrl(
    targetProfile?.portfolioUrl || ''
  );

  useEffect(() => {
    if (!open) return;
    setOwnTab(initialOwnTab);
    setCollabSentSuccess(false);
    setCollabError('');
    setProfileError('');
    setMediaError('');
    setProfileSaved(false);
    setPostError('');
    setPostSuccess(false);
    setEditingPolishId(null);
    setPolishError('');
    setAvatarLoadError(false);
    setCoverLoadError(false);

    if (initialConnectScript) {
      setOtherTab('connect');
      setCollabScriptId(initialConnectScript.id);
      setCollabPurpose('Story Option / Co-Production');
    } else {
      setOtherTab('timeline');
      setCollabScriptId('');
    }
    setCollabMessage('');
    setCollabContact(currentUser?.email || '');
  }, [open, targetUid, initialConnectScript, initialOwnTab, currentUser?.email]);

  useEffect(() => {
    if (!open || !isOwnProfile) return;
    setEditName(
      myCreatorProfile?.displayName ||
        userProfile?.displayName ||
        currentUser?.displayName ||
        ''
    );
    setEditRole(
      myCreatorProfile?.creativeRole ||
        (userProfile?.creatorType as CreativeRole) ||
        'Screenwriter'
    );
    setEditHeadline(myCreatorProfile?.headline || '');
    setEditBio(myCreatorProfile?.bio || '');
    setEditLocation(myCreatorProfile?.location || 'Sri Lanka');
    setEditSpecialties(myCreatorProfile?.specialties || '');
    setEditPortfolioUrl(myCreatorProfile?.portfolioUrl || '');
    setEditAvatarUrl(myCreatorProfile?.avatarUrl || '');
    setEditCoverUrl(myCreatorProfile?.coverUrl || '');
    setEditCoverTheme(myCreatorProfile?.coverTheme || 'midnight');
    setEditOpenCollab(myCreatorProfile ? myCreatorProfile.openToCollab : true);
    setEditIsPublic(myCreatorProfile ? myCreatorProfile.isPublic : true);
  }, [open, isOwnProfile, myCreatorProfile, userProfile, currentUser]);

  useEffect(() => {
    setAvatarLoadError(false);
  }, [activeAvatarUrl]);

  useEffect(() => {
    setCoverLoadError(false);
  }, [activeCoverUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !targetUid) return null;

  const handleToggleFollow = async () => {
    if (!currentUser) {
      onClose();
      onRequireSignIn();
      return;
    }
    if (!targetProfile) return;
    setFollowBusy(true);
    try {
      const myName =
        myCreatorProfile?.displayName ||
        userProfile?.displayName ||
        currentUser.displayName ||
        'Member';
      await toggleFollowCreator(
        currentUser,
        myName,
        targetUid,
        targetProfile.displayName,
        isFollowingTarget
      );
    } finally {
      setFollowBusy(false);
    }
  };

  const handlePickAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setAvatarBusy(true);
    setMediaError('');
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        targetWidth: 256,
        targetHeight: 256,
        maxChars: 140000,
      });
      setEditAvatarUrl(compressed);
      setAvatarLoadError(false);
      setOwnTab('settings');
    } catch (err) {
      setMediaError(
        err instanceof Error
          ? err.message
          : lang === Language.SI
            ? 'DP ඡායාරූපය සැකසීමට නොහැකි විය.'
            : 'Could not process profile photo.'
      );
    } finally {
      setAvatarBusy(false);
    }
  };

  const handlePickCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCoverBusy(true);
    setMediaError('');
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        targetWidth: 960,
        targetHeight: 360,
        maxChars: 240000,
      });
      setEditCoverUrl(compressed);
      setCoverLoadError(false);
      setOwnTab('settings');
    } catch (err) {
      setMediaError(
        err instanceof Error
          ? err.message
          : lang === Language.SI
            ? 'Cover ඡායාරූපය සැකසීමට නොහැකි විය.'
            : 'Could not process cover photo.'
      );
    } finally {
      setCoverBusy(false);
    }
  };

  const handleSaveOwnProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (editName.trim().length < 2) {
      setProfileError(
        lang === Language.SI
          ? 'ඔබේ නම අවම වශයෙන් අකුරු 2ක් විය යුතුය.'
          : 'Display name must be at least 2 characters.'
      );
      return;
    }

    setSavingProfile(true);
    setProfileError('');
    try {
      await updateCreatorPublicProfile(currentUser, {
        displayName: editName,
        creativeRole: editRole,
        headline: editHeadline,
        bio: editBio,
        location: editLocation,
        avatarUrl: editAvatarUrl,
        coverUrl: editCoverUrl,
        coverTheme: editCoverTheme,
        portfolioUrl: editPortfolioUrl,
        specialties: editSpecialties,
        openToCollab: editOpenCollab,
        isPublic: editIsPublic,
      });
      if (userProfile) {
        onUserProfileSynced({
          ...userProfile,
          displayName: editName.trim().slice(0, 100),
          creatorType: creativeRoleToAccountType(editRole),
          updatedAtIso: new Date().toISOString(),
        });
      }
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 3000);
    } catch {
      setProfileError(
        lang === Language.SI
          ? 'Profile තොරතුරු යාවත්කාලීන කිරීමට නොහැකි විය. කරුණාකර නැවත උත්සාහ කරන්න.'
          : 'Could not save profile changes. Please try again.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePublishTimelinePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (postTitle.trim().length < 3) {
      setPostError(
        lang === Language.SI
          ? 'සටහනේ මාතෘකාව අකුරු 3කට වඩා වැඩි විය යුතුය.'
          : 'Post headline must be at least 3 characters.'
      );
      return;
    }
    if (postBody.trim().length < 10) {
      setPostError(
        lang === Language.SI
          ? 'සටහනේ විස්තරය අවම වශයෙන් අකුරු 10ක් විය යුතුය.'
          : 'Post content must be at least 10 characters.'
      );
      return;
    }

    const linkedScript = creatorScripts.find((s) => s.id === postLinkedScriptId);
    setPostingBusy(true);
    setPostError('');
    try {
      await createCommunityPost({
        user: currentUser,
        authorName: displayTitle,
        authorRole: displayRole,
        category: postCategory,
        title: postTitle,
        body: postBody,
        linkedScriptId: linkedScript ? linkedScript.id : '',
        linkedScriptTitle: linkedScript ? linkedScript.title : '',
      });
      setPostTitle('');
      setPostBody('');
      setPostLinkedScriptId('');
      setPostSuccess(true);
      window.setTimeout(() => setPostSuccess(false), 2600);
    } catch {
      setPostError(
        lang === Language.SI
          ? 'සටහන පළ කිරීමට නොහැකි විය.'
          : 'Could not publish timeline post.'
      );
    } finally {
      setPostingBusy(false);
    }
  };

  const handleDownloadOwnScript = async (sub: PrivateSubmissionRecord) => {
    if (sub.chunkCount <= 0) return;
    setDownloadingScriptId(sub.scriptId);
    try {
      await downloadSubmissionFile(
        sub.scriptId,
        sub.chunkCount,
        sub.fileName,
        sub.fileMimeType
      );
    } finally {
      setDownloadingScriptId(null);
    }
  };

  const handleStartPolish = (sub: PrivateSubmissionRecord, pub?: PipelineProject) => {
    setEditingPolishId(sub.scriptId);
    setPolishTitle(pub?.title || sub.title);
    setPolishLogline(pub?.logline[lang] || sub.logline);
    setPolishSynopsis(pub?.synopsis[lang] || sub.logline);
    setPolishError('');
  };

  const handleSavePolish = async (e: React.FormEvent, scriptId: string) => {
    e.preventDefault();
    if (polishTitle.trim().length < 2) {
      setPolishError(
        lang === Language.SI
          ? 'කතාවේ නම අවම වශයෙන් අකුරු 2ක් විය යුතුය.'
          : 'Title must be at least 2 characters.'
      );
      return;
    }
    if (polishLogline.trim().length < 20) {
      setPolishError(
        lang === Language.SI
          ? 'Logline සාරාංශය අවම වශයෙන් අකුරු 20ක් විය යුතුය.'
          : 'Logline must be at least 20 characters.'
      );
      return;
    }
    if (polishSynopsis.trim().length < 20) {
      setPolishError(
        lang === Language.SI
          ? 'Synopsis විස්තරය අවම වශයෙන් අකුරු 20ක් විය යුතුය.'
          : 'Synopsis must be at least 20 characters.'
      );
      return;
    }

    setPolishSaving(true);
    setPolishError('');
    try {
      await polishPublicScriptDetails({
        scriptId,
        title: polishTitle,
        logline: polishLogline,
        synopsis: polishSynopsis,
      });
      setEditingPolishId(null);
      setPolishSavedId(scriptId);
      window.setTimeout(() => setPolishSavedId(null), 2600);
    } catch {
      setPolishError(
        lang === Language.SI
          ? 'කතා සාරාංශය යාවත්කාලීන කිරීමට නොහැකි විය. (Under Review පිටපත් සඳහා පමණි)'
          : 'Could not update story summary.'
      );
    } finally {
      setPolishSaving(false);
    }
  };

  const handleSendCollab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onClose();
      onRequireSignIn();
      return;
    }
    if (collabMessage.trim().length < 10) {
      setCollabError(
        lang === Language.SI
          ? 'කරුණාකර අවම වශයෙන් අකුරු 10ක කෙටි පණිවිඩයක් සටහන් කරන්න.'
          : 'Please write a message of at least 10 characters.'
      );
      return;
    }

    const matchedScript = creatorScripts.find((s) => s.id === collabScriptId);
    setSendingCollab(true);
    setCollabError('');
    try {
      await sendCollabRequest({
        user: currentUser,
        senderName:
          myCreatorProfile?.displayName ||
          userProfile?.displayName ||
          currentUser.displayName ||
          'Member',
        senderRole: myCreatorProfile?.creativeRole || 'Producer',
        recipientUid: targetUid,
        recipientName: displayTitle,
        scriptId: matchedScript ? matchedScript.id : '',
        scriptTitle: matchedScript ? matchedScript.title : '',
        purpose: collabPurpose,
        message: collabMessage,
        senderContact: collabContact,
      });
      setCollabSentSuccess(true);
      setCollabMessage('');
    } catch {
      setCollabError(
        lang === Language.SI
          ? 'සම්බන්ධතා පණිවිඩය යැවීමට නොහැකි විය. නැවත උත්සාහ කරන්න.'
          : 'Could not send collaboration request. Please try again.'
      );
    } finally {
      setSendingCollab(false);
    }
  };

  const handleRespondCollab = async (
    reqId: string,
    nextStatus: 'Accepted' | 'Declined'
  ) => {
    setRespondingId(reqId);
    try {
      await respondToCollabRequest(reqId, nextStatus, replyDrafts[reqId] || '');
    } finally {
      setRespondingId(null);
    }
  };

  const handleSignOut = async () => {
    onClose();
    await signOutCurrentUser();
  };

  const showPostsTimeline =
    (isOwnProfile && ownTab === 'timeline') ||
    (!isOwnProfile && otherTab === 'timeline');

  const showAboutView =
    (isOwnProfile && ownTab === 'about') ||
    (!isOwnProfile && otherTab === 'about');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="creator-profile-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl sm:rounded-3xl bg-[#080d19] border border-white/[0.12] overflow-hidden my-auto shadow-2xl max-h-[94vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hidden File Inputs for instant DP & Cover selection */}
        {isOwnProfile && (
          <>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handlePickAvatarFile}
            />
            <input
              ref={coverInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handlePickCoverFile}
            />
          </>
        )}

        {/* ==================== FACEBOOK-STYLE COVER + DP + TAB BAR HEADER ==================== */}
        <div className="border-b border-white/[0.08] bg-[#080d19] shrink-0">
          {/* Focused Header Block: Cover Banner + Overlapping DP + Name & Actions */}
          <div>
            {/* Cover Photo Banner */}
            <div className="relative h-36 sm:h-48 w-full overflow-hidden bg-[#060911]">
              {activeCoverUrl && !coverLoadError ? (
                <img
                  src={activeCoverUrl}
                  alt={`${displayTitle} cover`}
                  referrerPolicy="no-referrer"
                  onError={() => setCoverLoadError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div
                  className={`w-full h-full bg-gradient-to-br ${activeCoverTheme.gradientClass} relative`}
                >
                  <div
                    aria-hidden="true"
                    className="absolute -top-12 right-12 w-72 h-72 rounded-full bg-[#06b6d4]/15 blur-3xl"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute -bottom-12 left-10 w-72 h-72 rounded-full bg-[#4f46e5]/20 blur-3xl"
                  />
                </div>
              )}

              {/* Contrast Scrim */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#080d19] via-[#080d19]/30 to-black/25" />

              {/* Top-right Close Button */}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close profile"
                className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-slate-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer z-20"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Bottom-right Quick Cover Editor Button (Own Profile) */}
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() => {
                    if (ownTab === 'settings') {
                      coverInputRef.current?.click();
                    } else {
                      setOwnTab('settings');
                    }
                  }}
                  className="absolute bottom-3.5 right-3.5 px-3 py-1.5 rounded-lg bg-black/65 hover:bg-black/85 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer z-20"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span>
                    {ownTab === 'settings'
                      ? coverBusy
                        ? '...'
                        : lang === Language.SI
                          ? 'Cover ඡායාරූපයක් දමන්න'
                          : 'Upload Cover Photo'
                      : lang === Language.SI
                        ? 'Cover වෙනස් කරන්න'
                        : 'Edit Cover'}
                  </span>
                </button>
              )}
            </div>

            {/* Overlapping Circular DP + Identity + Primary Actions Row */}
            <div className="px-5 sm:px-8 pb-4 -mt-12 sm:-mt-16 relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
                {/* Circular Facebook-style Profile Picture (DP) */}
                <div className="relative w-24 h-24 sm:w-32 sm:h-32 shrink-0">
                  <div className="w-full h-full rounded-full ring-4 ring-[#080d19] bg-gradient-to-tr from-[#06b6d4] to-[#4f46e5] overflow-hidden flex items-center justify-center text-white font-display font-extrabold text-2xl sm:text-3xl shadow-xl shadow-cyan-500/20">
                    {activeAvatarUrl && !avatarLoadError ? (
                      <img
                        src={activeAvatarUrl}
                        alt={displayTitle}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarLoadError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{getInitials(displayTitle)}</span>
                    )}
                  </div>

                  {isOwnProfile && (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => avatarInputRef.current?.click()}
                      title={
                        lang === Language.SI
                          ? 'Profile DP ඡායාරූපය වෙනස් කරන්න'
                          : 'Change Profile Picture (DP)'
                      }
                      aria-label="Change Profile Picture"
                      className="absolute bottom-0.5 right-0.5 w-9 h-9 rounded-full bg-[#0f172a] hover:bg-[#06b6d4] text-white hover:text-slate-950 border-2 border-[#080d19] shadow-lg flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Identity Details */}
                <div className="min-w-0 sm:pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      id="creator-profile-modal-title"
                      className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white truncate"
                    >
                      {displayTitle}
                    </h2>
                    {isOwnProfile && !editIsPublic && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-300">
                        <Lock className="w-3 h-3" />
                        <span>{lang === Language.SI ? 'පෞද්ගලිකයි' : 'Private'}</span>
                      </span>
                    )}
                  </div>

                  {/* Clean Metadata Row (Zero Static Pills) */}
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-300 mt-0.5">
                    <span className="font-semibold text-[#38bdf8]">
                      {CREATIVE_ROLE_LABELS[displayRole][lang]}
                    </span>
                    {displayLocation ? (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{displayLocation}</span>
                        </span>
                      </>
                    ) : null}
                    {displayOpenToCollab && (
                      <>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-emerald-400 font-medium">
                          {lang === Language.SI
                            ? 'නිර්මාණ සඳහා විවෘතයි'
                            : 'Open to Collaborate'}
                        </span>
                      </>
                    )}
                  </div>

                  {displayHeadline && (
                    <p className="text-xs sm:text-sm text-slate-400 mt-1 line-clamp-1">
                      {displayHeadline}
                    </p>
                  )}

                  {/* Facebook-style Friends / Followers & Works Count */}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-2">
                    <span>
                      <strong className="text-white font-mono tabular-nums">
                        {targetProfile?.followersCount ?? 0}
                      </strong>{' '}
                      Followers
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>
                      <strong className="text-white font-mono tabular-nums">
                        {targetProfile?.followingCount ?? 0}
                      </strong>{' '}
                      Following
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>
                      <strong className="text-white font-mono tabular-nums">
                        {isOwnProfile ? myPrivateSubmissions.length : creatorScripts.length}
                      </strong>{' '}
                      {lang === Language.SI ? 'තිරපිටපත්' : 'Scripts'}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">
                      ·
                    </span>
                    <span>
                      <strong className="text-white font-mono tabular-nums">
                        {creatorPosts.length}
                      </strong>{' '}
                      {lang === Language.SI ? 'සටහන්' : 'Posts'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right-Side Primary Action Cluster */}
              <div className="flex flex-wrap items-center gap-2 shrink-0 md:pb-1">
                {isOwnProfile ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setOwnTab('settings')}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer ${
                        ownTab === 'settings'
                          ? 'bg-[#06b6d4] text-slate-950'
                          : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/10'
                      }`}
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>
                        {lang === Language.SI ? 'Profile සැකසුම්' : 'Edit Profile / Settings'}
                      </span>
                    </button>

                    {onNavigateSubmit && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onNavigateSubmit();
                        }}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#06b6d4] to-[#4f46e5] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:shadow-lg hover:shadow-cyan-500/25 transition-all whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {lang === Language.SI ? 'පිටපතක් යවන්න' : 'Submit Script'}
                        </span>
                      </button>
                    )}

                    {userIsAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenAdminPanel();
                        }}
                        className="px-3.5 py-2 rounded-xl border border-[#38bdf8]/40 bg-[#38bdf8]/10 hover:bg-[#38bdf8]/20 text-[#38bdf8] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{lang === Language.SI ? 'Admin පුවරුව' : 'Admin Vault'}</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {targetProfile && (
                      <button
                        type="button"
                        disabled={followBusy}
                        onClick={handleToggleFollow}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer ${
                          isFollowingTarget
                            ? 'border border-emerald-400/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                            : 'bg-white/[0.08] hover:bg-white/[0.15] text-white border border-white/10'
                        }`}
                      >
                        {isFollowingTarget ? (
                          <>
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Following</span>
                          </>
                        ) : (
                          <>
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{lang === Language.SI ? 'Follow කරන්න' : 'Follow'}</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setOtherTab('connect')}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#06b6d4] to-[#4f46e5] text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:shadow-lg hover:shadow-cyan-500/25 transition-all whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
                    >
                      <Handshake className="w-3.5 h-3.5" />
                      <span>
                        {lang === Language.SI ? 'පණිවිඩයක් යවන්න' : 'Message / Collaborate'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Facebook-style Horizontal Underline Navigation Bar */}
          <div className="px-5 sm:px-8 border-t border-white/[0.06] flex items-center gap-1 sm:gap-2 overflow-x-auto">
            {isOwnProfile ? (
              <>
                {[
                  {
                    id: 'timeline' as const,
                    label: lang === Language.SI ? 'මුල් පිටුව (Timeline)' : 'Timeline',
                  },
                  {
                    id: 'about' as const,
                    label: lang === Language.SI ? 'මම ගැන (About)' : 'About',
                  },
                  {
                    id: 'scripts' as const,
                    label:
                      lang === Language.SI
                        ? `තිරපිටපත් (${myPrivateSubmissions.length})`
                        : `My Scripts (${myPrivateSubmissions.length})`,
                  },
                  {
                    id: 'connections' as const,
                    label:
                      lang === Language.SI
                        ? `සම්බන්ධතා (${pendingIncomingCount > 0 ? `${pendingIncomingCount} නව` : incomingCollabs.length + outgoingCollabs.length})`
                        : `Network & Inbox (${pendingIncomingCount > 0 ? `${pendingIncomingCount} new` : incomingCollabs.length + outgoingCollabs.length})`,
                  },
                  {
                    id: 'settings' as const,
                    label: lang === Language.SI ? 'සැකසුම් (Settings)' : 'Settings',
                    isSettings: true,
                  },
                ].map((tab) => {
                  const active = ownTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOwnTab(tab.id)}
                      className={`px-3.5 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? 'border-[#38bdf8] text-[#38bdf8]'
                          : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.03]'
                      }`}
                    >
                      {tab.isSettings && <Settings className="w-3.5 h-3.5" />}
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </>
            ) : (
              <>
                {[
                  {
                    id: 'timeline' as const,
                    label: lang === Language.SI ? 'මුල් පිටුව (Timeline)' : 'Timeline',
                  },
                  {
                    id: 'scripts' as const,
                    label:
                      lang === Language.SI
                        ? `තිරපිටපත් (${creatorScripts.length})`
                        : `Screenplays (${creatorScripts.length})`,
                  },
                  {
                    id: 'about' as const,
                    label: lang === Language.SI ? 'විස්තර (About)' : 'About',
                  },
                  {
                    id: 'connect' as const,
                    label:
                      lang === Language.SI
                        ? 'සම්බන්ධ වන්න'
                        : 'Collaborate',
                  },
                ].map((tab) => {
                  const active = otherTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOtherTab(tab.id)}
                      className={`px-3.5 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'border-[#38bdf8] text-[#38bdf8]'
                          : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.03]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>

        {/* ==================== SCROLLABLE FACEBOOK-STYLE BODY ==================== */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1 bg-[#060911]">
          {/* ==================== 1. FACEBOOK-STYLE 2-COLUMN TIMELINE ==================== */}
          {showPostsTimeline && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT SIDEBAR: INTRO & QUICK INFO */}
              <aside className="lg:col-span-5 space-y-5">
                <div className="glass-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-white">
                      {lang === Language.SI ? 'හැඳින්වීම (Intro)' : 'Intro'}
                    </h3>
                    {isOwnProfile && (
                      <button
                        type="button"
                        onClick={() => setOwnTab('settings')}
                        className="text-xs font-semibold text-[#38bdf8] hover:underline cursor-pointer"
                      >
                        {lang === Language.SI ? 'වෙනස් කරන්න' : 'Edit'}
                      </button>
                    )}
                  </div>

                  {targetProfile?.bio ? (
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {targetProfile.bio}
                    </p>
                  ) : (
                    <p className="text-xs text-slate-400 italic">
                      {isOwnProfile
                        ? lang === Language.SI
                          ? 'ඔබ ගැන කෙටි විස්තරයක් Settings වෙතින් එක් කරන්න.'
                          : 'Add a short filmmaker bio from Settings to introduce yourself.'
                        : lang === Language.SI
                          ? 'තවම පෞද්ගලික විස්තරයක් එක් කර නොමැත.'
                          : 'No bio added yet.'}
                    </p>
                  )}

                  <div className="pt-3 border-t border-white/[0.08] space-y-2.5 text-xs text-slate-300">
                    <div className="flex items-start gap-2.5">
                      <Briefcase className="w-4 h-4 text-[#38bdf8] shrink-0 mt-0.5" />
                      <span>
                        <span className="text-slate-400">
                          {lang === Language.SI ? 'ක්ෂේත්‍රය: ' : 'Role: '}
                        </span>
                        <strong className="text-white">
                          {CREATIVE_ROLE_LABELS[displayRole][lang]}
                        </strong>
                      </span>
                    </div>

                    {displayLocation && (
                      <div className="flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 text-[#38bdf8] shrink-0 mt-0.5" />
                        <span>
                          <span className="text-slate-400">
                            {lang === Language.SI ? 'ප්‍රදේශය: ' : 'Based in '}
                          </span>
                          <strong className="text-white">{displayLocation}</strong>
                        </span>
                      </div>
                    )}

                    {targetProfile?.specialties && (
                      <div className="flex items-start gap-2.5">
                        <Sparkles className="w-4 h-4 text-[#38bdf8] shrink-0 mt-0.5" />
                        <span>
                          <span className="text-slate-400">
                            {lang === Language.SI ? 'කුසලතා: ' : 'Specialties: '}
                          </span>
                          <span className="text-slate-200">{targetProfile.specialties}</span>
                        </span>
                      </div>
                    )}

                    {activePortfolioUrl && (
                      <div className="flex items-start gap-2.5">
                        <Globe className="w-4 h-4 text-[#38bdf8] shrink-0 mt-0.5" />
                        <a
                          href={activePortfolioUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#38bdf8] hover:underline truncate inline-flex items-center gap-1"
                        >
                          <span className="truncate">{activePortfolioUrl}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    )}

                    {targetProfile?.createdAtIso && (
                      <div className="flex items-start gap-2.5">
                        <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        <span className="text-slate-400">
                          {lang === Language.SI ? 'සම්බන්ධ වූයේ ' : 'Joined '}
                          {formatShortDate(targetProfile.createdAtIso, lang)}
                        </span>
                      </div>
                    )}
                  </div>

                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={() => setOwnTab('settings')}
                      className="w-full py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      {lang === Language.SI
                        ? 'DP, නම සහ රැකියා ක්ෂේත්‍රය වෙනස් කරන්න'
                        : 'Edit DP, Name & Job Category'}
                    </button>
                  )}
                </div>

                {/* Quick Public Scripts Snapshot Card */}
                {creatorScripts.length > 0 && (
                  <div className="glass-card rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <Film className="w-4 h-4 text-[#38bdf8]" />
                        <span>
                          {lang === Language.SI
                            ? `ප්‍රසිද්ධ නිර්මාණ (${creatorScripts.length})`
                            : `Public Slate (${creatorScripts.length})`}
                        </span>
                      </h4>
                      <button
                        type="button"
                        onClick={() =>
                          isOwnProfile ? setOwnTab('scripts') : setOtherTab('scripts')
                        }
                        className="text-xs font-semibold text-[#38bdf8] hover:underline cursor-pointer"
                      >
                        {lang === Language.SI ? 'සියල්ල' : 'See All'}
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {creatorScripts.slice(0, 3).map((script) => (
                        <button
                          key={script.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectProject(script);
                          }}
                          className="w-full text-left p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] transition-colors cursor-pointer"
                        >
                          <p className="text-xs font-bold text-white truncate">
                            {script.title}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {script.genre} · {script.format} · {script.views ?? 0} views
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </aside>

              {/* RIGHT MAIN COLUMN: FACEBOOK-STYLE TIMELINE COMPOSER + FEED */}
              <div className="lg:col-span-7 space-y-5">
                {isOwnProfile && (
                  <form
                    onSubmit={handlePublishTimelinePost}
                    className="glass-card rounded-2xl p-5 space-y-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-tr from-[#06b6d4] to-[#4f46e5] flex items-center justify-center text-white font-bold text-xs shrink-0">
                        {activeAvatarUrl && !avatarLoadError ? (
                          <img
                            src={activeAvatarUrl}
                            alt={displayTitle}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          getInitials(displayTitle)
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">
                          {lang === Language.SI
                            ? `${displayTitle}, ඔබේ අලුත් නිර්මාණ අදහසක් බෙදාගන්න`
                            : `Share a project update or casting/crew call, ${displayTitle}`}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {lang === Language.SI
                            ? 'මෙය ඔබේ Profile Timeline එකේ සහ Community Hub හි පළ වේ.'
                            : 'Publishes to your profile timeline and Community Hub.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {COMMUNITY_CATEGORIES.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPostCategory(cat)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                            postCategory === cat
                              ? 'bg-[#06b6d4] text-slate-950'
                              : 'bg-white/[0.05] text-slate-300 hover:text-white'
                          }`}
                        >
                          {COMMUNITY_CATEGORY_LABELS[cat][lang]}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      maxLength={140}
                      value={postTitle}
                      onChange={(e) => setPostTitle(e.target.value)}
                      placeholder={
                        lang === Language.SI
                          ? 'සටහනේ මාතෘකාව (උදා: නව චිත්‍රපටයක් සඳහා රංගන ශිල්පීන් අවශ්‍යයි)'
                          : 'Headline (e.g. Casting & Crew Call for New Thriller Feature)'
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-[#060911] border border-white/10 text-xs sm:text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />

                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={postBody}
                      onChange={(e) => setPostBody(e.target.value)}
                      placeholder={
                        lang === Language.SI
                          ? 'විස්තරය මෙහි ලියන්න...'
                          : 'Write your update, story note, or collaboration details...'
                      }
                      className="w-full px-3.5 py-2 rounded-xl bg-[#060911] border border-white/10 text-xs sm:text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />

                    {creatorScripts.length > 0 && (
                      <select
                        value={postLinkedScriptId}
                        onChange={(e) => setPostLinkedScriptId(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-[#060911] border border-white/10 text-xs text-slate-200 focus:border-[#38bdf8] focus:outline-none"
                      >
                        <option value="">
                          {lang === Language.SI
                            ? 'තිරපිටපතක් සම්බන්ධ නොකරන්න (Optional)'
                            : 'No linked screenplay (Optional)'}
                        </option>
                        {creatorScripts.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    )}

                    {postError && <p className="text-xs text-rose-400">{postError}</p>}
                    {postSuccess && (
                      <p className="text-xs text-emerald-400 font-medium">
                        {lang === Language.SI
                          ? 'ඔබේ සටහන Timeline එකට එක් විය!'
                          : 'Posted to your timeline!'}
                      </p>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={postingBusy}
                        className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#06b6d4] to-[#4f46e5] text-white font-semibold text-xs inline-flex items-center gap-1.5 hover:shadow-lg hover:shadow-cyan-500/25 transition-all min-h-[38px] cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>
                          {postingBusy
                            ? lang === Language.SI
                              ? 'පළ කරමින්...'
                              : 'Posting...'
                            : lang === Language.SI
                              ? 'පළ කරන්න (Post)'
                              : 'Publish Post'}
                        </span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Timeline Feed Posts */}
                {creatorPosts.length === 0 ? (
                  <div className="glass-card rounded-2xl p-8 text-center space-y-2">
                    <p className="text-sm font-bold text-white">
                      {lang === Language.SI
                        ? 'Timeline හි තවම සටහන් කිසිවක් නැත'
                        : 'No timeline posts yet'}
                    </p>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      {isOwnProfile
                        ? lang === Language.SI
                          ? 'ඉහත කොටුවෙන් ඔබේ පළමු සටහන හෝ නිර්මාණ යාවත්කාලීනය පළ කරන්න.'
                          : 'Share your first creative update or collaboration call above.'
                        : lang === Language.SI
                          ? 'මෙම නිර්මාණකරුවා තවම Timeline සටහන් පළ කර නොමැත.'
                          : 'This creator has not shared any timeline posts yet.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {creatorPosts.map((post) => {
                      const canDeletePost =
                        (currentUser && currentUser.uid === post.authorUid) || userIsAdmin;
                      const linkedProj = post.linkedScriptId
                        ? publicScriptsMap.get(post.linkedScriptId)
                        : undefined;
                      return (
                        <article
                          key={post.postId}
                          className="glass-card rounded-2xl p-5 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-tr from-[#06b6d4] to-[#4f46e5] flex items-center justify-center text-white font-bold text-xs shrink-0">
                                {activeAvatarUrl && !avatarLoadError ? (
                                  <img
                                    src={activeAvatarUrl}
                                    alt={post.authorName}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  getInitials(post.authorName)
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-white truncate">
                                  {post.authorName}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                                  <span className="text-[#38bdf8] font-medium">
                                    {COMMUNITY_CATEGORY_LABELS[post.category][lang]}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>{formatShortDate(post.createdAtIso, lang)}</span>
                                </div>
                              </div>
                            </div>

                            {canDeletePost && (
                              <button
                                type="button"
                                onClick={() => void deleteCommunityPost(post.postId)}
                                aria-label="Delete post"
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/[0.05] transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          <h4 className="text-base font-bold text-white">{post.title}</h4>
                          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
                            {post.body}
                          </p>

                          {linkedProj && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectProject(linkedProj);
                              }}
                              className="w-full text-left p-3 rounded-xl bg-slate-950/70 border border-white/[0.08] hover:border-[#38bdf8]/40 transition-colors cursor-pointer"
                            >
                              <p className="text-xs font-bold text-[#38bdf8]">
                                {linkedProj.title}
                              </p>
                              <p className="text-[11px] text-slate-400 line-clamp-1 mt-0.5">
                                {linkedProj.logline[lang]}
                              </p>
                            </button>
                          )}

                          <div className="pt-2 border-t border-white/[0.06] flex items-center gap-5 text-xs text-slate-400 font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#38bdf8]" />
                              <span>{post.likesCount}</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <MessageSquare className="w-3.5 h-3.5 text-[#38bdf8]" />
                              <span>{post.commentsCount}</span>
                            </span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== 2. ABOUT TAB ==================== */}
          {showAboutView && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
              <div className="glass-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-white">
                    {lang === Language.SI
                      ? 'වෘත්තීය තොරතුරු (Work & Bio)'
                      : 'Work, Discipline & Bio'}
                  </h3>
                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={() => setOwnTab('settings')}
                      className="text-xs font-semibold text-[#38bdf8] hover:underline cursor-pointer"
                    >
                      {lang === Language.SI ? 'Settings හි සංස්කරණය කරන්න' : 'Edit in Settings'}
                    </button>
                  )}
                </div>

                <div className="space-y-3 text-xs sm:text-sm">
                  <div>
                    <p className="text-slate-400 text-xs">
                      {lang === Language.SI ? 'රැකියා ක්ෂේත්‍රය (Job Category)' : 'Job Category'}
                    </p>
                    <p className="font-bold text-[#38bdf8] mt-0.5">
                      {CREATIVE_ROLE_LABELS[displayRole][lang]}
                    </p>
                  </div>

                  {displayHeadline && (
                    <div>
                      <p className="text-slate-400 text-xs">
                        {lang === Language.SI ? 'වෘත්තීය තනතුර (Headline)' : 'Headline'}
                      </p>
                      <p className="text-white mt-0.5">{displayHeadline}</p>
                    </div>
                  )}

                  <div>
                    <p className="text-slate-400 text-xs">
                      {lang === Language.SI ? 'හැඳින්වීම (Bio)' : 'Biography'}
                    </p>
                    <p className="text-slate-200 leading-relaxed whitespace-pre-wrap mt-1">
                      {targetProfile?.bio ||
                        (lang === Language.SI
                          ? 'තවම Bio විස්තරයක් ඇතුළත් කර නොමැත.'
                          : 'No biography provided yet.')}
                    </p>
                  </div>
                </div>
              </div>

              <div className="glass-card rounded-2xl p-6 space-y-4">
                <h3 className="text-base font-bold text-white">
                  {lang === Language.SI
                    ? 'ප්‍රදේශය, කුසලතා හා සබැඳි'
                    : 'Location, Specialties & Links'}
                </h3>

                <div className="space-y-3 text-xs sm:text-sm">
                  <div>
                    <p className="text-slate-400 text-xs">
                      {lang === Language.SI ? 'පදිංචි නගරය / ප්‍රදේශය' : 'City / Location'}
                    </p>
                    <p className="text-white mt-0.5">
                      {displayLocation || 'Sri Lanka'}
                    </p>
                  </div>

                  <div>
                    <p className="text-slate-400 text-xs">
                      {lang === Language.SI ? 'විශේෂ කුසලතා හා ශානර' : 'Specialties & Genres'}
                    </p>
                    <p className="text-slate-200 mt-0.5">
                      {targetProfile?.specialties ||
                        (lang === Language.SI
                          ? 'සඳහන් කර නොමැත'
                          : 'Not specified')}
                    </p>
                  </div>

                  <div>
                    <p className="text-slate-400 text-xs">
                      {lang === Language.SI ? 'Showreel / Portfolio සබැඳිය' : 'Portfolio / Showreel URL'}
                    </p>
                    {activePortfolioUrl ? (
                      <a
                        href={activePortfolioUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#38bdf8] hover:underline inline-flex items-center gap-1 mt-0.5 break-all"
                      >
                        <span>{activePortfolioUrl}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ) : (
                      <p className="text-slate-400 mt-0.5">
                        {lang === Language.SI ? 'සබැඳියක් එක් කර නොමැත' : 'None added'}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-slate-400 text-xs">
                      {lang === Language.SI ? 'සහයෝගීතා තත්ත්වය' : 'Collaboration Status'}
                    </p>
                    <p
                      className={`font-semibold mt-0.5 ${
                        displayOpenToCollab ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {displayOpenToCollab
                        ? lang === Language.SI
                          ? 'නව චිත්‍රපට හා කතාමාලා නිර්මාණ සඳහා විවෘතයි'
                          : 'Open to New Film & Series Collaborations'
                        : lang === Language.SI
                          ? 'දැනට කාර්යබහුලයි'
                          : 'Currently Unavailable'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== 3. OWN SUBMITTED SCRIPTS TAB ==================== */}
          {isOwnProfile && ownTab === 'scripts' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">
                    {lang === Language.SI
                      ? 'ඔබ ඉදිරිපත් කළ තිරපිටපත් සහ පරීක්ෂණ තත්ත්වය'
                      : 'Your Submitted Screenplays & Editorial Review Status'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {lang === Language.SI
                      ? 'අපගේ තේරීම් කමිටුව මගින් ඔබේ පිටපත පරීක්ෂා කරන ආකාරය මෙහි සජීවීව යාවත්කාලීන වේ.'
                      : 'Track live review stages and editorial board notes for every script you submit.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onNavigateSubmit) {
                      onNavigateSubmit();
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#06b6d4] to-[#4f46e5] text-white text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    {lang === Language.SI ? 'නව පිටපතක් යවන්න' : 'Submit New Script'}
                  </span>
                </button>
              </div>

              {myPrivateSubmissions.length === 0 ? (
                <div className="glass-card rounded-2xl p-8 text-center">
                  <p className="text-sm font-semibold text-white">
                    {lang === Language.SI
                      ? 'ඔබ තවම කිසිදු තිරපිටපතක් ඉදිරිපත් කර නොමැත'
                      : 'You have not submitted any screenplays yet'}
                  </p>
                  <p className="text-xs text-slate-400 mt-1.5 max-w-md mx-auto">
                    {lang === Language.SI
                      ? 'ඔබ තිරපිටපතක් Upload කළ සැණින් එහි NDA යොමු අංකය සහ පරීක්ෂණ මට්ටම (Pending Review → Shortlisted → Pitch Deck Ready) මෙතැනින් බලාගත හැකිය.'
                      : 'Once you upload a screenplay, its NDA reference, view count, and editorial review stage appear here automatically.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {myPrivateSubmissions.map((sub) => {
                    const stepIndex =
                      sub.reviewStatus === 'Pitch Deck Ready'
                        ? 3
                        : sub.reviewStatus === 'Shortlisted'
                          ? 2
                          : sub.reviewStatus === 'Pending Review'
                            ? 1
                            : 0;
                    const pubProject = publicScriptsMap.get(sub.scriptId);
                    const views = pubProject?.views ?? 0;
                    const canPolishPublic =
                      pubProject && pubProject.status === ProjectStatus.UNDER_REVIEW;
                    const isEditingThis = editingPolishId === sub.scriptId;

                    return (
                      <div
                        key={sub.scriptId}
                        className="glass-card rounded-2xl p-5 space-y-4"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                              <span className="font-mono tabular-nums text-[#38bdf8] font-semibold">
                                {sub.referenceId}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{sub.genre}</span>
                              <span aria-hidden="true">·</span>
                              <span>{sub.format}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatShortDate(sub.createdAtIso, lang)}</span>
                            </div>

                            <h4 className="text-lg font-bold text-white mt-1">
                              {pubProject?.title || sub.title}
                            </h4>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 shrink-0 text-xs">
                            <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-300">
                              <Eye className="w-3.5 h-3.5 text-[#38bdf8]" />
                              <span>
                                {lang === Language.SI
                                  ? `නැරඹුම් ${views}`
                                  : `${views} views`}
                              </span>
                            </span>

                            {onOpenCommunityForScript && pubProject && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onOpenCommunityForScript(sub.scriptId);
                                }}
                                className="px-3 py-1.5 rounded-lg border border-[#38bdf8]/40 bg-[#38bdf8]/10 hover:bg-[#38bdf8]/20 text-[#38bdf8] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Users className="w-3.5 h-3.5" />
                                <span>
                                  {lang === Language.SI
                                    ? 'ප්‍රජා අදහස් ගන්න'
                                    : 'Get Community Notes'}
                                </span>
                              </button>
                            )}

                            {canPolishPublic && (
                              <button
                                type="button"
                                onClick={() =>
                                  isEditingThis
                                    ? setEditingPolishId(null)
                                    : handleStartPolish(sub, pubProject)
                                }
                                className="px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/[0.06] text-slate-200 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <PenLine className="w-3.5 h-3.5 text-[#38bdf8]" />
                                <span>
                                  {lang === Language.SI
                                    ? 'කතාව Polish කරන්න'
                                    : 'Polish Summary'}
                                </span>
                              </button>
                            )}

                            {sub.chunkCount > 0 && (
                              <button
                                type="button"
                                disabled={downloadingScriptId === sub.scriptId}
                                onClick={() => handleDownloadOwnScript(sub)}
                                className="px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/[0.06] text-slate-200 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5 text-[#38bdf8]" />
                                <span>
                                  {downloadingScriptId === sub.scriptId
                                    ? '...'
                                    : lang === Language.SI
                                      ? 'මගේ NDA ගොනුව'
                                      : 'My NDA File'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>

                        {polishSavedId === sub.scriptId && (
                          <p className="text-xs text-emerald-400 font-medium">
                            {lang === Language.SI
                              ? 'ඔබේ කතාවේ Public Logline සහ Synopsis සාර්ථකව යාවත්කාලීන (Polish) කරන ලදී!'
                              : 'Your public story Logline & Synopsis have been updated!'}
                          </p>
                        )}

                        {isEditingThis && (
                          <form
                            onSubmit={(e) => handleSavePolish(e, sub.scriptId)}
                            className="p-4 rounded-xl bg-slate-950/90 border border-[#38bdf8]/35 space-y-3"
                          >
                            <p className="text-xs font-semibold text-[#38bdf8]">
                              {lang === Language.SI
                                ? 'ප්‍රජාවේ අදහස් අනුව කතාවේ නම, Logline සහ Synopsis තවදුරටත් ඔපමට්ටම් කරන්න (ඔබේ NDA පිටපත් ගොනුව රහසිගතවම පවතී)'
                                : 'Polish your public Title, Logline & Synopsis based on community feedback (your NDA file stays locked)'}
                            </p>

                            <div>
                              <label className="block text-xs text-slate-300 mb-1">
                                {lang === Language.SI ? 'කතාවේ නම (Title)' : 'Working Title'}
                              </label>
                              <input
                                type="text"
                                maxLength={140}
                                value={polishTitle}
                                onChange={(e) => setPolishTitle(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/10 text-xs sm:text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-xs text-slate-300 mb-1">
                                {lang === Language.SI
                                  ? 'කෙටි සාරාංශය (Polished Logline)'
                                  : 'Polished Logline'}
                              </label>
                              <textarea
                                rows={2}
                                maxLength={1000}
                                value={polishLogline}
                                onChange={(e) => setPolishLogline(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/10 text-xs sm:text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-xs text-slate-300 mb-1">
                                {lang === Language.SI
                                  ? 'විස්තරාත්මක කතා සැලැස්ම (Polished Synopsis)'
                                  : 'Polished Synopsis'}
                              </label>
                              <textarea
                                rows={3}
                                maxLength={1500}
                                value={polishSynopsis}
                                onChange={(e) => setPolishSynopsis(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg bg-[#060911] border border-white/10 text-xs sm:text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                              />
                            </div>

                            {polishError && (
                              <p className="text-xs text-rose-400">{polishError}</p>
                            )}

                            <div className="flex items-center gap-2.5">
                              <button
                                type="submit"
                                disabled={polishSaving}
                                className="px-4 py-2 rounded-lg bg-[#06b6d4] hover:bg-[#38bdf8] text-slate-950 font-semibold text-xs cursor-pointer"
                              >
                                {polishSaving
                                  ? lang === Language.SI
                                    ? 'සුරකිමින්...'
                                    : 'Saving...'
                                  : lang === Language.SI
                                    ? 'Polish කළ කතාව සුරකින්න'
                                    : 'Save Polished Story'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPolishId(null)}
                                className="px-3.5 py-2 rounded-lg border border-white/15 text-slate-300 text-xs cursor-pointer"
                              >
                                {lang === Language.SI ? 'අවලංගු කරන්න' : 'Cancel'}
                              </button>
                            </div>
                          </form>
                        )}

                        {/* Visual 3-Step Review Status Tracker */}
                        {sub.reviewStatus === 'Archived' ? (
                          <div className="py-2.5 px-3.5 rounded-xl bg-slate-900/90 border border-white/10 text-xs text-slate-300">
                            {lang === Language.SI
                              ? 'තත්ත්වය: සංරක්ෂිත ලේඛනාගාරයට යොමු කර ඇත (Archived)'
                              : 'Status: Archived from active slate'}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                            {[
                              {
                                step: 1,
                                si: '1. පරීක්ෂාවට යොමු කර ඇත',
                                en: '1. Pending Review',
                              },
                              {
                                step: 2,
                                si: '2. මූලික වටයෙන් තෝරාගෙන ඇත',
                                en: '2. Shortlisted',
                              },
                              {
                                step: 3,
                                si: '3. Pitch Deck සූදානම්!',
                                en: '3. Pitch Deck Ready',
                              },
                            ].map((item) => {
                              const active = stepIndex >= item.step;
                              const isCurrent = stepIndex === item.step;
                              return (
                                <div
                                  key={item.step}
                                  className={`px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                                    isCurrent
                                      ? 'border-[#38bdf8]/60 bg-[#38bdf8]/12 text-white'
                                      : active
                                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                        : 'border-white/[0.06] bg-slate-950/60 text-slate-500'
                                  }`}
                                >
                                  {active ? (
                                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#38bdf8]" />
                                  ) : (
                                    <Clock className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span className="truncate">
                                    {lang === Language.SI ? item.si : item.en}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {sub.adminNotes ? (
                          <div className="p-3.5 rounded-xl bg-slate-950/80 border border-white/10 text-xs space-y-1">
                            <p className="font-semibold text-[#38bdf8]">
                              {lang === Language.SI
                                ? 'සංස්කාරක මණ්ඩලයේ සටහන (Editorial Feedback):'
                                : 'Editorial Board Coverage Note:'}
                            </p>
                            <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">
                              {sub.adminNotes}
                            </p>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400">
                            {lang === Language.SI
                              ? 'සංස්කාරක මණ්ඩලයේ විශේෂ සටහන් ලැබුණු වහාම මෙහි දිස්වේ.'
                              : 'Editorial coverage notes will appear here once reviewed by our script advisors.'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ==================== 4. NETWORK & COLLABORATION INBOX ==================== */}
          {isOwnProfile && ownTab === 'connections' && (
            <div className="space-y-8">
              <div className="space-y-3">
                <h3 className="text-base font-bold text-white">
                  {lang === Language.SI
                    ? `ඔබ වෙත ලැබුණු නිර්මාණ හා කතා ඇරයුම් (${incomingCollabs.length})`
                    : `Incoming Story & Collaboration Inquiries (${incomingCollabs.length})`}
                </h3>

                {incomingCollabs.length === 0 ? (
                  <div className="glass-card rounded-2xl p-6 text-xs sm:text-sm text-slate-400">
                    {lang === Language.SI
                      ? 'වෙනත් නිෂ්පාදකයෙකු, අධ්‍යක්ෂවරයෙකු හෝ රචකයෙකු ඔබේ නිර්මාණයකට කැමති වී ඔබව සම්බන්ධ කරගත් විට එම පණිවිඩ මෙහි දිස්වේ.'
                      : 'When producers, directors, or fellow creators reach out to collaborate, their inquiries appear here.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {incomingCollabs.map((req) => (
                      <div
                        key={req.requestId}
                        className="glass-card rounded-2xl p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onInspectCreator(req.senderUid, req.senderName)
                              }
                              className="font-bold text-white hover:text-[#38bdf8] transition-colors cursor-pointer"
                            >
                              {req.senderName}
                            </button>
                            <span aria-hidden="true" className="text-slate-500">
                              ·
                            </span>
                            <span className="text-[#38bdf8]">
                              {CREATIVE_ROLE_LABELS[req.senderRole][lang]}
                            </span>
                            <span aria-hidden="true" className="text-slate-500">
                              ·
                            </span>
                            <span className="text-slate-400">
                              {COLLAB_PURPOSE_LABELS[req.purpose][lang]}
                            </span>
                          </div>

                          <span
                            className={`font-semibold ${
                              req.status === 'Accepted'
                                ? 'text-emerald-400'
                                : req.status === 'Declined'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>

                        {req.scriptTitle && (
                          <p className="text-xs text-slate-300">
                            {lang === Language.SI ? 'අදාළ තිරපිටපත: ' : 'Regarding Script: '}
                            <strong className="text-white">{req.scriptTitle}</strong>
                          </p>
                        )}

                        <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {req.message}
                        </p>

                        {req.senderContact && (
                          <p className="text-xs text-slate-300">
                            {lang === Language.SI
                              ? 'සම්බන්ධ කරගත හැකි තොරතුරු: '
                              : 'Direct Contact: '}
                            <span className="font-mono text-[#38bdf8]">
                              {req.senderContact}
                            </span>
                          </p>
                        )}

                        {req.status === 'Pending' ? (
                          <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                            <input
                              type="text"
                              maxLength={1000}
                              value={replyDrafts[req.requestId] || ''}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [req.requestId]: e.target.value,
                                }))
                              }
                              placeholder={
                                lang === Language.SI
                                  ? 'පිළිතුරු සටහනක් හෝ ඔබේ WhatsApp / Email අංකය මෙහි ලියන්න...'
                                  : 'Write a reply note or share your preferred contact details...'
                              }
                              className="w-full px-3.5 py-2 rounded-lg bg-[#060911] border border-white/10 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
                            />
                            <div className="flex items-center gap-2.5">
                              <button
                                type="button"
                                disabled={respondingId === req.requestId}
                                onClick={() =>
                                  handleRespondCollab(req.requestId, 'Accepted')
                                }
                                className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>
                                  {lang === Language.SI
                                    ? 'පිළිගන්න (Accept)'
                                    : 'Accept & Reply'}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={respondingId === req.requestId}
                                onClick={() =>
                                  handleRespondCollab(req.requestId, 'Declined')
                                }
                                className="px-4 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-slate-300 font-semibold text-xs cursor-pointer"
                              >
                                {lang === Language.SI ? 'ප්‍රතික්ෂේප කරන්න' : 'Decline'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          req.replyNote && (
                            <p className="text-xs text-slate-400 pt-2 border-t border-white/[0.08]">
                              {lang === Language.SI ? 'ඔබේ පිළිතුර: ' : 'Your Reply: '}
                              <span className="text-slate-200">{req.replyNote}</span>
                            </p>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Sent Inquiries */}
              <div className="space-y-3">
                <h3 className="text-base font-bold text-white">
                  {lang === Language.SI
                    ? `ඔබ යැවූ සම්බන්ධතා පණිවිඩ (${outgoingCollabs.length})`
                    : `Inquiries You Sent (${outgoingCollabs.length})`}
                </h3>

                {outgoingCollabs.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {lang === Language.SI
                      ? 'ඔබ තවම වෙනත් නිර්මාණකරුවෙකු වෙත සම්බන්ධතා පණිවිඩයක් යවා නොමැත.'
                      : 'You have not sent any collaboration inquiries yet.'}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {outgoingCollabs.map((req) => (
                      <div
                        key={req.requestId}
                        className="glass-card rounded-2xl p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              onInspectCreator(req.recipientUid, req.recipientName)
                            }
                            className="font-bold text-white hover:text-[#38bdf8] cursor-pointer"
                          >
                            {lang === Language.SI ? 'වෙත: ' : 'To: '}
                            {req.recipientName}
                          </button>
                          <span
                            className={`font-semibold ${
                              req.status === 'Accepted'
                                ? 'text-emerald-400'
                                : req.status === 'Declined'
                                  ? 'text-rose-400'
                                  : 'text-amber-400'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        {req.scriptTitle && (
                          <p className="text-xs text-[#38bdf8]">{req.scriptTitle}</p>
                        )}
                        <p className="text-xs text-slate-300">{req.message}</p>
                        {req.replyNote && (
                          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                            <strong>
                              {lang === Language.SI ? 'ලැබුණු පිළිතුර: ' : 'Creator Reply: '}
                            </strong>
                            {req.replyNote}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Followers & Following Lists */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-white/[0.08]">
                <div>
                  <h4 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#38bdf8]" />
                    <span>
                      {lang === Language.SI
                        ? `ඔබව Follow කරන අය (${myIncomingFollows.length})`
                        : `Followers (${myIncomingFollows.length})`}
                    </span>
                  </h4>
                  {myIncomingFollows.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      {lang === Language.SI ? 'තවම කිසිවෙකු නැත.' : 'No followers yet.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {myIncomingFollows.map((f) => (
                        <button
                          key={f.followId}
                          type="button"
                          onClick={() => onInspectCreator(f.followerUid, f.followerName)}
                          className="w-full text-left px-3.5 py-2.5 rounded-xl glass-card text-xs font-semibold text-slate-200 hover:text-[#38bdf8] flex items-center justify-between cursor-pointer"
                        >
                          <span className="truncate">{f.followerName}</span>
                          <span className="text-[#38bdf8] shrink-0">Profile →</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#38bdf8]" />
                    <span>
                      {lang === Language.SI
                        ? `ඔබ Follow කරන අය (${myOutgoingFollows.length})`
                        : `Following (${myOutgoingFollows.length})`}
                    </span>
                  </h4>
                  {myOutgoingFollows.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      {lang === Language.SI
                        ? 'තවම කිසිවෙකු Follow කර නොමැත.'
                        : 'Not following anyone yet.'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {myOutgoingFollows.map((f) => (
                        <button
                          key={f.followId}
                          type="button"
                          onClick={() =>
                            onInspectCreator(f.followingUid, f.followingName)
                          }
                          className="w-full text-left px-3.5 py-2.5 rounded-xl glass-card text-xs font-semibold text-slate-200 hover:text-[#38bdf8] flex items-center justify-between cursor-pointer"
                        >
                          <span className="truncate">{f.followingName}</span>
                          <span className="text-[#38bdf8] shrink-0">Profile →</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ==================== 5. SETTINGS & ADVANCED PROFILE EDITOR TAB ==================== */}
          {isOwnProfile && ownTab === 'settings' && (
            <form onSubmit={handleSaveOwnProfile} className="space-y-6 max-w-4xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-white">
                    {lang === Language.SI
                      ? 'Profile සැකසුම් සහ සංස්කරණය (Profile Settings)'
                      : 'Profile Editor & Account Settings'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {lang === Language.SI
                      ? 'ඔබේ DP ඡායාරූපය, Cover පින්තූරය, නම සහ ඔබ සිනමා ක්ෂේත්‍රයේ නියැලෙන රැකියා ක්ෂේත්‍රය (Job Category) මෙතැනින් වෙනස් කරන්න.'
                      : 'Customize your profile picture (DP), cover backdrop, display name, filmmaking job category, and public bio.'}
                  </p>
                </div>

                {profileSaved && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {lang === Language.SI
                        ? 'සැකසුම් සුරකින ලදී!'
                        : 'Profile Settings Saved!'}
                    </span>
                  </span>
                )}
              </div>

              {/* CARD 1: DP & COVER PHOTO STUDIO */}
              <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#38bdf8]" />
                  <span>
                    {lang === Language.SI
                      ? '1. Profile ඡායාරූපය (DP) සහ Cover පින්තූරය'
                      : '1. Profile Picture (DP) & Cover Banner'}
                  </span>
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* DP Uploader */}
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-full ring-2 ring-[#38bdf8]/40 bg-gradient-to-tr from-[#06b6d4] to-[#4f46e5] overflow-hidden flex items-center justify-center text-white font-display font-extrabold text-xl shrink-0">
                      {editAvatarUrl && !avatarLoadError ? (
                        <img
                          src={editAvatarUrl}
                          alt={editName || displayTitle}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        getInitials(editName || displayTitle)
                      )}
                    </div>

                    <div className="space-y-2 min-w-0">
                      <p className="text-xs font-semibold text-white">
                        {lang === Language.SI
                          ? 'Profile ඡායාරූපය (DP)'
                          : 'Profile Picture (DP)'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={avatarBusy}
                          onClick={() => avatarInputRef.current?.click()}
                          className="px-3.5 py-2 rounded-lg bg-[#06b6d4]/15 hover:bg-[#06b6d4]/25 border border-[#38bdf8]/40 text-[#38bdf8] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {avatarBusy
                              ? '...'
                              : lang === Language.SI
                                ? 'DP එකක් තෝරන්න'
                                : 'Upload DP'}
                          </span>
                        </button>

                        {editAvatarUrl && (
                          <button
                            type="button"
                            onClick={() => setEditAvatarUrl('')}
                            className="px-3 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-slate-300 text-xs font-medium cursor-pointer"
                          >
                            {lang === Language.SI ? 'ඉවත් කරන්න' : 'Remove'}
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {lang === Language.SI
                          ? 'PNG, JPG හෝ WebP ඡායාරූපයක් තෝරන්න (ස්වයංක්‍රීයව Crop වේ).'
                          : 'PNG, JPG or WebP — auto-cropped & optimized.'}
                      </p>
                    </div>
                  </div>

                  {/* Cover Photo + Theme Presets */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-white">
                        {lang === Language.SI
                          ? 'Cover පින්තූරය හෝ තේමාව'
                          : 'Cover Photo & Theme'}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={coverBusy}
                          onClick={() => coverInputRef.current?.click()}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5 text-[#38bdf8]" />
                          <span>
                            {coverBusy
                              ? '...'
                              : lang === Language.SI
                                ? 'Cover ඡායාරූපය'
                                : 'Upload Cover'}
                          </span>
                        </button>
                        {editCoverUrl && (
                          <button
                            type="button"
                            onClick={() => setEditCoverUrl('')}
                            className="px-2.5 py-1.5 rounded-lg border border-white/15 text-slate-300 text-xs cursor-pointer"
                          >
                            {lang === Language.SI ? 'ඉවත්' : 'Reset'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-5 gap-2">
                      {COVER_THEMES.map((theme) => {
                        const selected = !editCoverUrl && editCoverTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => {
                              setEditCoverUrl('');
                              setEditCoverTheme(theme.id);
                            }}
                            title={lang === Language.SI ? theme.labelSi : theme.labelEn}
                            className={`h-10 rounded-lg bg-gradient-to-br ${theme.gradientClass} border transition-all cursor-pointer flex items-center justify-center ${
                              selected
                                ? 'border-[#38bdf8] ring-2 ring-[#38bdf8]/40'
                                : 'border-white/10 hover:border-white/30'
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5 text-[#38bdf8]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {mediaError && <p className="text-xs text-rose-400">{mediaError}</p>}
              </div>

              {/* CARD 2: NAME & JOB CATEGORY (ACTRESS / ACTOR / PRODUCER / WRITER / ETC.) */}
              <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[#38bdf8]" />
                  <span>
                    {lang === Language.SI
                      ? '2. නම සහ ඔබේ රැකියා ක්ෂේත්‍රය (Job Category)'
                      : '2. Display Name & Job Category'}
                  </span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {lang === Language.SI ? 'ඔබේ නම (Display Name)' : 'Display Name'}
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {lang === Language.SI
                        ? 'වෘත්තීය තනතුර / හඳුන්වාදීම (Headline)'
                        : 'Professional Headline / Custom Title'}
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={editHeadline}
                      onChange={(e) => setEditHeadline(e.target.value)}
                      placeholder={
                        lang === Language.SI
                          ? 'උදා: ප්‍රධාන රංගන ශිල්පිනී සහ විධායක නිෂ්පාදක'
                          : 'e.g. Lead Actress & Independent Film Producer'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Visual Job Category Picker Grid */}
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-2">
                    {lang === Language.SI
                      ? 'ඔබ සිනමා ක්ෂේත්‍රයේ මොනවාද කරන්නේ? (Job Category තෝරන්න)'
                      : 'Select Your Primary Job Category'}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {CREATIVE_ROLES.map((role) => {
                      const active = editRole === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setEditRole(role)}
                          className={`px-3.5 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer ${
                            active
                              ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-white'
                              : 'border-white/10 bg-[#060911]/80 text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <span className="truncate">{CREATIVE_ROLE_LABELS[role][lang]}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {lang === Language.SI
                      ? 'විශේෂ කුසලතා, භාෂා හෝ කැමති ශානර (Specialties)'
                      : 'Specialties, Genres & Skills'}
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={editSpecialties}
                    onChange={(e) => setEditSpecialties(e.target.value)}
                    placeholder={
                      lang === Language.SI
                        ? 'උදා: Thriller, Drama, සිංහල/ඉංග්‍රීසි රංගනය, Feature Film Production'
                        : 'e.g. Psychological Thriller, Bilingual Acting, Line Producing'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                  />
                </div>
              </div>

              {/* CARD 3: BIO, LOCATION, LINKS & PRIVACY */}
              <div className="glass-card rounded-2xl p-5 sm:p-6 space-y-4">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#38bdf8]" />
                  <span>
                    {lang === Language.SI
                      ? '3. විස්තර, සබැඳි සහ රහස්‍යතා සැකසුම්'
                      : '3. Bio, Location, Portfolio & Privacy'}
                  </span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {lang === Language.SI ? 'ප්‍රදේශය / නගරය' : 'City / Location'}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={editLocation}
                      onChange={(e) => setEditLocation(e.target.value)}
                      placeholder={lang === Language.SI ? 'කොළඹ, ශ්‍රී ලංකාව' : 'Colombo, Sri Lanka'}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {lang === Language.SI
                        ? 'Showreel / IMDb / Portfolio සබැඳිය'
                        : 'Showreel / IMDb / Social Portfolio Link'}
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={editPortfolioUrl}
                      onChange={(e) => setEditPortfolioUrl(e.target.value)}
                      placeholder="https://youtube.com/... or https://imdb.com/..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {lang === Language.SI
                      ? 'ඔබ පිළිබඳ විස්තරය (Bio)'
                      : 'Filmmaker / Talent Biography (Bio)'}
                  </label>
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    placeholder={
                      lang === Language.SI
                        ? 'ඔබේ නිර්මාණ අත්දැකීම්, දායක වූ චිත්‍රපට හෝ ඔබ සම්බන්ධ වීමට කැමති නිර්මාණ ගැන විස්තර කරන්න...'
                        : 'Share your experience, past productions, and the types of projects you want to join...'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                  />
                </div>

                <div className="space-y-3 pt-1">
                  <label className="flex items-center gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editOpenCollab}
                      onChange={(e) => setEditOpenCollab(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#06b6d4]"
                    />
                    <span className="text-xs sm:text-sm text-slate-200">
                      {lang === Language.SI
                        ? 'නව චිත්‍රපට / කතාමාලා නිර්මාණ සඳහා සම්බන්ධ වීමට විවෘතයි (Open to Collaborate)'
                        : 'Show as Open to Collaborate for casting, directing & co-production'}
                    </span>
                  </label>

                  <label className="flex items-center gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={editIsPublic}
                      onChange={(e) => setEditIsPublic(e.target.checked)}
                      className="w-4 h-4 rounded accent-[#06b6d4]"
                    />
                    <span className="text-xs sm:text-sm text-slate-200">
                      {lang === Language.SI
                        ? 'Community Hub හි සිනමාකරුවන්ගේ නාමාවලියේ මගේ Profile එක පෙන්වන්න (Public Profile)'
                        : 'List my profile in the public Filmmaker Directory'}
                    </span>
                  </label>
                </div>
              </div>

              {profileError && <p className="text-xs text-rose-400">{profileError}</p>}

              {/* SAVE & ACCOUNT ACTIONS BAR */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="text-xs text-slate-400 space-y-0.5">
                  <p>
                    {lang === Language.SI ? 'ගිණුම: ' : 'Signed in as '}
                    <span className="text-slate-200 font-medium">{currentUser?.email}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="px-4 py-2.5 rounded-xl border border-white/15 hover:bg-white/[0.06] text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 min-h-[42px] cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{lang === Language.SI ? 'ගිණුමෙන් ඉවත් වන්න' : 'Sign Out'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#06b6d4] to-[#4f46e5] text-white font-semibold text-xs inline-flex items-center gap-2 hover:shadow-lg hover:shadow-cyan-500/25 transition-all min-h-[42px] cursor-pointer"
                  >
                    {profileSaved ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>
                          {lang === Language.SI
                            ? 'සැකසුම් සුරකින ලදී!'
                            : 'Settings Saved!'}
                        </span>
                      </>
                    ) : (
                      <span>
                        {savingProfile
                          ? lang === Language.SI
                            ? 'සුරකිමින් පවතී...'
                            : 'Saving...'
                          : lang === Language.SI
                            ? 'සැකසුම් සුරකින්න (Save Changes)'
                            : 'Save Profile Settings'}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* ==================== OTHER CREATOR SCRIPTS TAB ==================== */}
          {!isOwnProfile && otherTab === 'scripts' && (
            <div className="space-y-4">
              {creatorScripts.length === 0 ? (
                <div className="glass-card rounded-2xl p-8 text-center text-xs sm:text-sm text-slate-400">
                  {lang === Language.SI
                    ? 'මෙම නිර්මාණකරුවා විසින් තවම ප්‍රසිද්ධ ගැලරියට තිරපිටපත් එක් කර නොමැත.'
                    : 'This creator has not published any public screenplays yet.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {creatorScripts.map((script) => (
                    <div
                      key={script.id}
                      className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mb-1.5">
                          <span className="text-[#38bdf8] font-semibold">
                            {script.status}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{script.genre}</span>
                          <span aria-hidden="true">·</span>
                          <span>{script.format}</span>
                        </div>
                        <h4 className="text-lg font-bold text-white">{script.title}</h4>
                        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-2 line-clamp-3">
                          {script.logline[lang]}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onSelectProject(script);
                          }}
                          className="text-xs font-semibold text-slate-200 hover:text-[#38bdf8] cursor-pointer"
                        >
                          {lang === Language.SI ? 'කතාව කියවන්න →' : 'Read Coverage →'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCollabScriptId(script.id);
                            setOtherTab('connect');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#38bdf8]/15 hover:bg-[#38bdf8]/25 text-[#38bdf8] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Handshake className="w-3.5 h-3.5" />
                          <span>
                            {lang === Language.SI
                              ? 'මේ කතාව ගැන කතා කරන්න'
                              : 'Inquire About Story'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== OTHER CREATOR DIRECT CONNECT TAB ==================== */}
          {!isOwnProfile && otherTab === 'connect' && (
            <div className="max-w-2xl">
              {!currentUser ? (
                <div className="glass-card rounded-2xl p-8 text-center space-y-4">
                  <p className="text-base font-bold text-white">
                    {lang === Language.SI
                      ? `${displayTitle} සමඟ සෘජුව සම්බන්ධ වීමට ගිණුමට පිවිසෙන්න`
                      : `Sign in to connect directly with ${displayTitle}`}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                    {lang === Language.SI
                      ? 'ඔබේ නිර්මාණකරු ගිණුම හරහා තිරපිටපත් නිෂ්පාදනය හෝ චිත්‍රපට කටයුතු සඳහා ආරක්ෂිතව පණිවිඩ යැවිය හැකිය.'
                      : 'Sign in with your member account to send private story option or filmmaking collaboration requests.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequireSignIn();
                    }}
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#06b6d4] to-[#4f46e5] text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === Language.SI
                      ? 'ලියාපදිංචි වන්න / Login වන්න'
                      : 'Register / Sign In'}
                  </button>
                </div>
              ) : collabSentSuccess ? (
                <div className="glass-card rounded-2xl p-8 text-center space-y-3 border border-emerald-500/30">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                  <h4 className="text-lg font-bold text-white">
                    {lang === Language.SI
                      ? 'ඔබේ සම්බන්ධතා පණිවිඩය සාර්ථකව යොමු කෙරිණි!'
                      : 'Collaboration Inquiry Sent!'}
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                    {lang === Language.SI
                      ? `${displayTitle} ඔබේ පණිවිඩයට පිළිතුරු දුන් විට ඔබේ Profile පිටුවේ "සම්බන්ධතා" කොටසින් එය බලාගත හැකිය.`
                      : `When ${displayTitle} responds, you will see their reply inside your Profile under Network & Inbox.`}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleSendCollab} className="space-y-4">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {lang === Language.SI
                        ? `${displayTitle} වෙත සෘජු නිර්මාණ ඇරයුමක් යවන්න`
                        : `Send a Collaboration or Story Inquiry to ${displayTitle}`}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      {lang === Language.SI
                        ? 'මෙම පණිවිඩය පෞද්ගලිකව අදාළ නිර්මාණකරුවාගේ Profile ගිණුමට පමණක් ලැබේ.'
                        : 'This private inquiry is visible only to you and the recipient creator.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        {lang === Language.SI ? 'සම්බන්ධ වීමේ අරමුණ' : 'Collaboration Purpose'}
                      </label>
                      <select
                        value={collabPurpose}
                        onChange={(e) =>
                          setCollabPurpose(e.target.value as CollabPurpose)
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                      >
                        {COLLAB_PURPOSES.map((p) => (
                          <option key={p} value={p}>
                            {COLLAB_PURPOSE_LABELS[p][lang]}
                          </option>
                        ))}
                      </select>
                    </div>

                    {creatorScripts.length > 0 && (
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1.5">
                          {lang === Language.SI
                            ? 'අදාළ තිරපිටපත (අත්‍යවශ්‍ය නොවේ)'
                            : 'Referenced Screenplay (Optional)'}
                        </label>
                        <select
                          value={collabScriptId}
                          onChange={(e) => setCollabScriptId(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                        >
                          <option value="">
                            {lang === Language.SI
                              ? 'සාමාන්‍ය සිනමා සම්බන්ධතාවක්'
                              : 'General Filmmaking Inquiry'}
                          </option>
                          {creatorScripts.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {lang === Language.SI ? 'ඔබේ පණිවිඩය / යෝජනාව' : 'Your Proposal / Message'}
                    </label>
                    <textarea
                      rows={4}
                      maxLength={1200}
                      value={collabMessage}
                      onChange={(e) => setCollabMessage(e.target.value)}
                      placeholder={
                        lang === Language.SI
                          ? 'ඔබ කැමති වූ කතාව හෝ එක්ව නිර්මාණය කිරීමට අදහස් කරන චිත්‍රපට ව්‍යාපෘතිය ගැන කෙටියෙන් සඳහන් කරන්න...'
                          : 'Share what resonated with you about their story or how you would like to collaborate...'
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {lang === Language.SI
                        ? 'ඔබව සම්බන්ධ කරගත හැකි Email හෝ WhatsApp (කැමති නම් පමණක්)'
                        : 'Your Direct Email or WhatsApp (Optional — Shared Privately)'}
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={collabContact}
                      onChange={(e) => setCollabContact(e.target.value)}
                      placeholder="name@email.com / +94 7X XXX XXXX"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#060911] border border-white/10 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                    />
                  </div>

                  {collabError && <p className="text-xs text-rose-400">{collabError}</p>}

                  <button
                    type="submit"
                    disabled={sendingCollab}
                    className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#06b6d4] to-[#4f46e5] text-white font-semibold text-xs inline-flex items-center gap-2 hover:shadow-lg hover:shadow-cyan-500/25 transition-all min-h-[42px] cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {sendingCollab
                        ? lang === Language.SI
                          ? 'යොමු කරමින් පවතී...'
                          : 'Sending...'
                        : lang === Language.SI
                          ? 'සම්බන්ධතා පණිවිඩය යවන්න'
                          : 'Send Collaboration Request'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
