// AxNox Craft 둘러보기·사용 방법 내용 (guide.js 가 읽음). 그림은 guide/*.webp — tools/guide/shots.mjs 로 다시 찍습니다.
window.AXNOX_GUIDE = {
  app: 'craft',
  name: 'AxNox Craft',
  version: 1,
  tour: [
    { img: 'guide/tour-1.webp', title: 'AxNox Craft에 오신 걸 환영해요',
      text: 'AxNox 앱을 한곳에서 <b>설치·업데이트·제거</b>하는 앱입니다. 앱을 하나씩 찾아 받을 필요 없이 여기서 고르면 됩니다.' },
    { img: 'guide/tour-2.webp', title: '카드에서 바로 설치',
      text: '앱 카드의 <b>설치</b>를 누르면 받아서 설치까지 알아서 합니다. 설치한 앱은 <b>실행</b> 버튼으로 바로 켤 수 있어요.' },
    { img: 'guide/tour-3.webp', title: '업데이트는 한 번에',
      text: '새 버전이 나오면 위에 요약 바가 뜹니다. <b>모두 업데이트</b>로 한꺼번에 바꾸거나, 카드마다 따로 업데이트하세요.' },
    { img: 'guide/tour-4.webp', title: '왼쪽 탭으로 골라 보기',
      text: '<b>설치됨</b>·<b>업데이트</b> 탭으로 필요한 앱만 보고, <b>테스터</b> 탭에서 의견을 보내고, <b>UI 팩</b>으로 앱 모양을 바꿉니다.' },
    { img: 'guide/tour-5.webp', title: '도움이 필요하면 설정에서',
      text: '이 안내는 <b>설정 › 도움말</b>에서 언제든 다시 볼 수 있어요. 어디서든 <kbd>F1</kbd>을 누르면 사용 방법이 열립니다.' },
  ],
  help: [
    { id: 'install', title: '앱 설치·실행', lead: '전체 앱 탭에는 지금 받을 수 있는 AxNox 앱이 모두 나옵니다.',
      items: [
        { title: '설치하기', text: '카드의 <b>설치</b>를 누르세요. 진행 막대가 끝나면 <b>실행</b> 버튼이 생깁니다. 설치 위치는 설정에서 바꿀 수 있어요.', img: 'guide/help-card.webp' },
        { title: '앱 찾기', text: '오른쪽 위 검색 칸에 이름 일부를 적으면 맞는 앱만 남습니다.' },
        { title: '이미 설치한 앱', text: '<b>설치됨</b> 탭에 따로 모입니다. Craft 밖에서 설치한 AxNox 앱도 Windows 설치 목록에서 찾아 보여 줍니다.' },
      ] },
    { id: 'update', title: '업데이트', lead: 'Craft는 켤 때와 새로고침할 때 새 버전이 있는지 확인합니다.',
      items: [
        { title: '모두 업데이트', text: '새 버전이 있으면 위에 요약 바가 뜹니다. <b>모두 업데이트</b>는 차례로 하나씩 바꿉니다.', img: 'guide/help-sumbar.webp' },
        { title: '앱이 켜져 있어 실패할 때', text: '실행 중인 앱은 바꿀 수 없어요. 그 앱을 완전히 종료(트레이 아이콘 포함)한 뒤 다시 업데이트하세요.' },
        { title: 'Craft 자체 업데이트', text: 'Craft 카드의 <b>업데이트 후 다시 시작</b>을 누르면 새 버전으로 바뀌고 다시 켜집니다.' },
      ] },
    { id: 'remove', title: '앱 제거',
      items: [
        { title: '지우기', text: '설치한 앱 카드의 휴지통 버튼을 누르고 확인하세요. 앱에 저장한 데이터는 남아 있어서 다시 설치하면 이어서 쓸 수 있어요.' },
      ] },
    { id: 'tester', title: '테스터·의견 보내기', lead: '테스터로 연결하면 앱 의견을 개발자에게 바로 보낼 수 있어요.',
      items: [
        { title: 'Hub 연결', text: '받은 초대 코드를 <b>테스터</b> 탭의 Hub 연결에 넣고 <b>연결</b>을 누르세요. 코드가 없으면 <b>테스터 신청</b>을 보내고 승인을 기다리면 됩니다.', img: 'guide/help-tester.webp' },
        { title: '의견 보내기', text: '앱과 종류(버그·제안·기타)를 고르고 내용을 적어 <b>보내기</b>. 앱 이름·버전·OS 종류만 함께 갑니다.' },
      ] },
    { id: 'packs', title: 'UI 팩', lead: 'UI 팩은 앱의 화면 파일을 바꿔 모양을 바꾸는 꾸미기 묶음입니다.',
      items: [
        { title: '팩 설치', text: '<b>UI 팩</b> 탭에서 카드를 눌러 미리 보고 <b>설치</b>. 그 앱을 다시 켜면 적용됩니다.', img: 'guide/help-packs.webp' },
        { title: '원래대로', text: '위쪽 <b>이 PC에 적용된 화면</b>에서 그 앱의 <b>기본으로</b>를 누르고 앱을 다시 켜세요. 화면이 깨져 앱을 못 쓰겠으면 앱을 <code>AXNOX_UI_SAFE=1</code>로 켜면 팩 없이 열립니다.' },
        { title: '직접 만들기', text: '<b>만드는 법</b>을 누르면 화면 폴더 구조와 올리는 방법이 나옵니다.' },
      ] },
    { id: 'settings', title: '설정',
      items: [
        { title: '앱 목록 주소', text: '보통은 비워 두세요. 다른 카탈로그를 쓸 때만 웹 주소나 파일 경로를 넣습니다.' },
        { title: '새 앱 설치 위치', text: '정해 두면 새로 설치하는 앱이 그 폴더 안에 생깁니다. 이미 설치한 앱은 원래 자리에서 업데이트돼요.' },
      ] },
  ],
};
