import type { Language } from './entry'

export const REPOSITORY_URL = 'https://github.com/handykang/featuremap'
export const COMMENT_EXAMPLE_URL = `${REPOSITORY_URL}/pull/18`

export const INSTALL_COMMANDS = [
  'git clone https://github.com/handykang/featuremap.git',
  'cd featuremap',
  'pnpm install && pnpm build',
  'node packages/cli/dist/bin.js dev examples/photosorter --open',
]

const ko = {
  skipToContent: '본문으로 건너뛰기',
  nav: { label: '주요 메뉴', features: '기능', start: '시작하기', demo: '데모 열기' },
  otherLanguage: { label: 'English', language: 'en', href: '../?lang=en' },
  theme: { switchToLight: '밝은 화면으로 바꾸기', switchToDark: '어두운 화면으로 바꾸기' },
  hero: {
    title: ['앱 화면과 흐름을,', '지도 한 장으로.'],
    description:
      '화면이 어떻게 이어지는지 보고, 실제로 쓰는 모습을 재생하고, 버전마다 바뀐 화면을 비교하세요.',
    demo: '데모 열기',
    github: 'GitHub',
  },
  replayVideo: {
    alt: '사진 정리 앱 포토소터의 화면 다섯 개가 화살표로 이어진 지도',
    caption: '사진 정리 앱 포토소터의 흐름을 재생한 화면',
    play: '재생',
    pause: '멈춤',
  },
  map: {
    label: '화면 지도',
    title: '화면이 어디로 이어지는지 한눈에.',
    description: '화면 사진을 카드로 놓고 화살표로 잇습니다. 카드를 누르면 누가, 언제 보는 화면인지 나옵니다.',
    link: '지도 열어 보기',
    alt: '지도에서 날짜별 정리 결과 카드를 열어 누가, 언제, 어디서 보는 화면인지 확인하는 모습',
  },
  replay: {
    label: '흐름 재생',
    title: '실제로 누른 그대로 재생합니다.',
    description:
      '누를 순서를 적어 두면 앱을 직접 조작하며 녹화합니다. 누른 곳과 입력한 글자가 지도 위에 그대로 보입니다.',
    link: '재생해 보기',
    alt: '묶음 이름을 입력하는 장면이 지도 위에 크게 열린 세로 영상',
    videoTitle: '영상으로 저장하기',
    videoDescription: '지도 위에서 움직이는 모습을 MP4로 저장합니다. 가로나 세로로 크기를 정할 수 있습니다.',
    videoNote: 'MP4로 저장할 때만 ffmpeg가 필요합니다.',
    terminal: [
      { command: 'featuremap record examples/photosorter', output: '✓ date-organize: 5 steps, 15.5s, saved replays/date-organize.webm' },
      { command: 'featuremap video examples/photosorter --size 1080x1350 --out photosorter.mp4', output: '✓ date-organize: 20.9s, 628 frames, saved photosorter.mp4' },
    ],
  },
  compare: {
    label: '버전 비교',
    title: '지난 버전과 무엇이 달라졌나요?',
    description: '두 버전을 고르면 추가하고, 바꾸고, 지운 화면이 표시됩니다. 전후 화면과 달라진 설명을 함께 볼 수 있습니다.',
    link: '1.1.0과 1.2.0 비교하기',
    slider: { label: '포토소터 첫 화면의 전후 비교', before: 'v1.1.0', after: 'v1.2.0', valueText: '이전 화면 {value}%' },
    beforeAlt: '포토소터 1.1.0의 첫 화면',
    afterAlt: '포토소터 1.2.0의 첫 화면',
    changesAlt: '첫 화면 카드에서 무엇을, 어떻게, 막혔을 때 설명이 바뀐 부분을 표시한 목록',
  },
  pullRequest: {
    label: 'PR에 붙이기',
    title: '바뀐 화면을 PR에서 바로 봅니다.',
    storyTitle: '스토리라인',
    storyDescription: '보여 줄 화면을 순서대로 고르면 그림 한 장이 됩니다. 복사해서 PR에 붙여 넣으세요.',
    storyLink: '스토리라인 열어 보기',
    storyAlt: '첫 화면, 날짜별 결과, 폴더 미리보기를 순서대로 이은 그림',
    commentTitle: '자동 댓글',
    commentDescription: 'GitHub Actions에 연결해 두면 PR에서 바뀐 화면을 전후 표로 알려 줍니다. 다시 푸시하면 같은 댓글을 고칩니다.',
    commentLink: '실제 댓글 보기',
    comment: {
      author: 'github-actions',
      heading: '바뀐 화면 5개',
      columns: ['화면', '전', '후'],
      changed: '변경',
      landing: '첫 화면',
      folders: '날짜 폴더 미리보기',
    },
  },
  more: {
    label: '그 밖의 기능',
    capture: {
      title: '화면 자동 촬영',
      description: '웹 화면을 열어 다시 찍고, 달라진 사진만 바꿉니다.',
      command: 'featuremap capture examples/photosorter',
      output: '✓ landing · web: saved shots/landing-web-2.webp\n= date-result · web: unchanged',
    },
    conditions: {
      title: '언제 보이는 화면인지',
      description: '누가, 언제, 어디서, 무엇을, 왜, 어떻게 보는지 적습니다. 모르는 칸은 비워 두세요.',
      rows: [
        ['누가', '방문자'],
        ['언제', '사이트에 처음 들어왔을 때'],
        ['막히면', '「사진 고르기」로 파일을 직접 고른다'],
      ],
    },
    agent: {
      title: 'AI도 같은 파일을 읽습니다',
      description: '지도를 그리는 JSON을 AI 에이전트도 그대로 읽습니다. 필요한 카드만 골라 줄 수 있습니다.',
      command: 'featuremap query examples/photosorter --card landing --format md',
      output: '- when: 사이트에 처음 들어왔을 때\n- routes: /, /?demo\n- code: apps/web/src/app/start/StartScreen.jsx, …',
    },
  },
  useCase: {
    label: '실제 사용 예',
    title: '출강이오에서는 이렇게 씁니다.',
    description: '출강업체 회원가입 화면을 지도로 잇고, 디자인과 비교하고, 그림 한 장으로 정리했습니다. 비교와 스토리라인 사진은 이전 버전의 featuremap 화면입니다.',
    swipeHint: '사진을 옆으로 밀면 나머지가 보입니다.',
    map: {
      title: '가입 순서를 지도로 봅니다',
      description: '약관 동의에서 아이디 입력, 중복확인으로 이어집니다. 이미 있는 아이디일 때 다시 입력하러 돌아가는 길도 보입니다.',
      alt: '출강업체 회원가입 지도. 약관 동의, 아이디, 중복확인 카드가 화살표로 이어지고, 이미 있는 아이디 카드에서 아이디 카드로 화살표가 돌아간다',
      enlarge: '지도 크게 보기',
    },
    compare: {
      title: '디자인과 실제 화면을 비교합니다',
      description: '같은 약관 동의 화면을 Figma 원본, 모바일 웹, 앱 순서로 나란히 놓았습니다.',
      alt: '약관 동의 카드 하나에 Figma 원본, 모바일 웹, 앱 화면이 나란히 놓인 모습',
      enlarge: '비교 화면 크게 보기',
    },
    storyline: {
      title: '그림 한 장으로 공유합니다',
      description: '화면 네 개를 순서대로 이은 스토리라인입니다. 지도를 열지 않아도 흐름을 볼 수 있습니다.',
      alt: '약관 동의, 아이디 빈 값 검증, 이미 있는 아이디, 사용 가능한 아이디 화면을 순서대로 이은 스토리라인',
      enlarge: '스토리라인 크게 보기',
    },
    sample: {
      title: '열어 볼 수 있는 샘플',
      description: '데모의 출강이오 샘플은 위의 회원가입 지도와 다른 지도입니다. 로그인 없이 볼 수 있는 공개 화면만 담았습니다.',
      link: '공개 화면 샘플 열기',
    },
  },
  start: {
    label: '시작하기',
    title: '내려받아 바로 실행하세요.',
    description: 'Node 20 이상과 pnpm이 필요합니다. npm에는 아직 올리지 않아 저장소에서 실행합니다.',
    copy: '복사',
    copied: '복사했어요',
    commandsLabel: '실행 명령',
    note: '화면 촬영과 녹화에는 Playwright가, MP4 저장에는 ffmpeg도 필요합니다.',
    readme: '내 앱에 쓰는 법',
    readmeHref: `${REPOSITORY_URL}/blob/main/README.ko.md`,
    llms: 'AI 에이전트용 안내',
  },
  footer: { license: 'MIT 라이선스 오픈소스' },
} as const

type Copy<T> = T extends string ? string : { readonly [Key in keyof T]: Copy<T[Key]> }
export type HomeContent = Copy<typeof ko>

const en: HomeContent = {
  skipToContent: 'Skip to content',
  nav: { label: 'Main', features: 'Features', start: 'Get started', demo: 'Open demo' },
  otherLanguage: { label: '한국어', language: 'ko', href: './ko/?lang=ko' },
  theme: { switchToLight: 'Switch to light mode', switchToDark: 'Switch to dark mode' },
  hero: {
    title: ['Every screen and flow,', 'on one map.'],
    description: 'See how your app’s screens connect, replay a real session, and compare what changed between versions.',
    demo: 'Open demo',
    github: 'GitHub',
  },
  replayVideo: {
    alt: 'A map of five screens from PhotoSorter, a photo sorting app, joined by arrows',
    caption: 'Replaying a flow from PhotoSorter, a photo sorting app',
    play: 'Play',
    pause: 'Pause',
  },
  map: {
    label: 'Screen map',
    title: 'See where every screen leads.',
    description: 'Screenshots become cards, joined by arrows. Open a card to see who gets that screen, and when.',
    link: 'Open the map',
    alt: 'The “Sorted by date” card opened on the map, showing who gets the screen, when and where',
  },
  replay: {
    label: 'Flow replay',
    title: 'Replay the real clicks.',
    description: 'List the steps and featuremap drives your app while it records. Every click and typed word shows up on the map.',
    link: 'Play a flow',
    alt: 'A portrait video frame with a batch name being typed, opened large over the map',
    videoTitle: 'Save it as a video',
    videoDescription: 'Export the moving map as an MP4, in landscape or portrait.',
    videoNote: 'Only the MP4 export needs ffmpeg.',
    terminal: [
      { command: 'featuremap record examples/photosorter', output: '✓ date-organize: 5 steps, 15.5s, saved replays/date-organize.webm' },
      { command: 'featuremap video examples/photosorter --size 1080x1350 --out photosorter.mp4', output: '✓ date-organize: 20.9s, 628 frames, saved photosorter.mp4' },
    ],
  },
  compare: {
    label: 'Version compare',
    title: 'What changed since last time?',
    description: 'Pick two versions to mark every screen that was added, changed or removed. See before and after, plus the text that differs.',
    link: 'Compare 1.1.0 with 1.2.0',
    slider: { label: 'PhotoSorter start screen, before and after', before: 'v1.1.0', after: 'v1.2.0', valueText: '{value}% before' },
    beforeAlt: 'PhotoSorter 1.1.0 start screen',
    afterAlt: 'PhotoSorter 1.2.0 start screen',
    changesAlt: 'The start screen card with changes marked in What, How and If blocked',
  },
  pullRequest: {
    label: 'Pull requests',
    title: 'Show the screens in the pull request.',
    storyTitle: 'Storylines',
    storyDescription: 'Pick screens in order and get one picture. Copy it and paste it into the pull request.',
    storyLink: 'Open a storyline',
    storyAlt: 'The start screen, the result by date and the folder preview joined in order',
    commentTitle: 'Automatic comments',
    commentDescription: 'Connect GitHub Actions to get a before and after table of the changed screens. A new push updates the same comment.',
    commentLink: 'See a real comment (Korean)',
    comment: {
      author: 'github-actions',
      heading: '5 changed screens',
      columns: ['Screen', 'Before', 'After'],
      changed: 'Changed',
      landing: 'Start screen',
      folders: 'Folder preview',
    },
  },
  more: {
    label: 'Also included',
    capture: {
      title: 'Automatic screenshots',
      description: 'Opens your web screens, takes them again and replaces only what changed.',
      command: 'featuremap capture examples/photosorter',
      output: '✓ landing · web: saved shots/landing-web-2.webp\n= date-result · web: unchanged',
    },
    conditions: {
      title: 'When a screen appears',
      description: 'Note who, when, where, what, why and how. Leave a field empty when you don’t know.',
      rows: [
        ['Who', 'Visitor'],
        ['When', 'First visit to the site'],
        ['If blocked', 'Use “Choose photos” to pick files'],
      ],
    },
    agent: {
      title: 'AI reads the same file',
      description: 'The JSON behind the map works for AI agents too. Hand them only the cards they need.',
      command: 'featuremap query examples/photosorter --card landing --format md',
      output: '- who: visitor\n- routes: /, /?demo\n- code: apps/web/src/app/start/StartScreen.jsx, …',
    },
  },
  useCase: {
    label: 'In real use',
    title: 'How Chulgang uses it.',
    description: 'Chulgang mapped its partner sign-up, compared it with the design and put it in one picture. The screens are in Korean, and the comparison and storyline show an earlier version of featuremap.',
    swipeHint: 'Swipe a picture sideways to see the rest.',
    map: {
      title: 'See the sign-up order on a map',
      description: 'Terms lead to the ID, then to the duplicate check. If the ID is taken, an arrow shows the way back to enter another.',
      alt: 'The partner sign-up map: terms, ID and duplicate check cards joined by arrows, with an arrow from the “ID already taken” card back to the ID card',
      enlarge: 'View the map larger',
    },
    compare: {
      title: 'Compare the design with the real screens',
      description: 'The same terms screen side by side: the Figma original, the mobile web and the app.',
      alt: 'One card for the terms screen with the Figma original, the mobile web and the app side by side',
      enlarge: 'View the comparison larger',
    },
    storyline: {
      title: 'Share it as one picture',
      description: 'A storyline joins the four screens in order, so people can follow the flow without opening the map.',
      alt: 'A storyline of four screens in order: terms, empty ID check, ID already taken and ID available',
      enlarge: 'View the storyline larger',
    },
    sample: {
      title: 'A sample you can open',
      description: 'The Chulgang sample in the demo is a different map from the sign-up above. It has only public screens that need no login.',
      link: 'Open the public screens sample',
    },
  },
  start: {
    label: 'Get started',
    title: 'Clone it and run it.',
    description: 'You need Node 20 or newer and pnpm. It isn’t on npm yet, so run it from the repository.',
    copy: 'Copy',
    copied: 'Copied',
    commandsLabel: 'Commands to run',
    note: 'Screenshots and recording need Playwright. Saving an MP4 also needs ffmpeg.',
    readme: 'Use it with your app',
    readmeHref: `${REPOSITORY_URL}#readme`,
    llms: 'Guide for AI agents',
  },
  footer: { license: 'Open source under the MIT License' },
}

export const HOME_CONTENT: Record<Language, HomeContent> = { ko, en }
