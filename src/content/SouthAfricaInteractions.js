import { NEVADA_INTERACTIONS } from './NevadaInteractions.js';

// The archive story and copy-release interaction remain shared across worlds.
export const SOUTH_AFRICA_INTERACTIONS = {
  'Data Center': {
    ...NEVADA_INTERACTIONS['Data Center'],
    hover: ['이곳에는 무엇이 있을까요?', 'Wat sou hier binne wees?'],
    phrases: [
      ['걱정마요. 당신이 클라우드에 전송한 사진은', 'Moenie bekommerd wees nie. Die foto wat jy na die wolk gestuur het,'],
      ['잘 보관되고 있어요.', 'word veilig bewaar.'],
      ['방금 복사본이 또 만들어졌어요.', 'Daar is pas weer ’n kopie gemaak.'],
      ['이거 봤죠?', 'Jy het dit gesien, né?'],
    ],
  },
};
