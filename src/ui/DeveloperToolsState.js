const dateLabel = day => day === 'ddp' ? 'DDP' : `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;

export function recordingStatus({ session, pinnedDay, writes, archive, error }) {
  if (error || writes.lastError) return { tone: 'error', title: '저장 확인 필요', detail: error || writes.lastError };
  if (session.activeDay !== pinnedDay) return { tone: 'waiting', title: '전시 일차 적용 중', detail: '시작 화면으로 전환하고 있습니다.' };
  if (writes.developerPhotoSession) return { tone: 'waiting', title: '테스트 모드 · 전시 저장 제외', detail: '테스트 사진과 배치는 저장하지 않습니다. 전시 시작 화면으로 돌아가면 정상 기록을 재개합니다.' };
  if (session.activeDay === 'rehearsal') return { tone: 'idle', title: '리허설 · 전시 기록 시작 전', detail: '아래에서 전시 일차를 시작하세요. 리허설 기록은 별도로 보관됩니다.' };
  if (writes.pending) return { tone: 'waiting', title: `${dateLabel(session.activeDay)} 기록 저장 중`, detail: `${writes.pending}개 저장 작업을 처리하고 있습니다.` };
  if (archive?.captures || archive?.worlds) return { tone: 'saved', title: `${dateLabel(session.activeDay)} 기록 저장 확인`, detail: '저장소에서 실제 기록을 확인했습니다. 새 기록도 같은 일차에 누적됩니다.' };
  return { tone: 'ready', title: `${dateLabel(session.activeDay)} 기록 준비 · 첫 저장 대기`, detail: '저장소 읽기 확인. 관람객이 촬영하면 원본 사진이 이 일차에 기록됩니다.' };
}
