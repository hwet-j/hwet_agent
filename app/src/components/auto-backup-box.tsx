import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { syncTasks } from '@/automation/controls';
import { Button } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { folderName, KEEP, parseAuto, pickAutoFolder, stopAuto, type AutoState } from '@/core/autoBackup';
import { autoBackup, autoStore } from '@/core/autoBackupRun';

/** 설정의 백업 칸 안: 폴더에 자동 백업 켜기·상태·끄기 */
export function AutoBackupBox() {
  const [s, setS] = useState<AutoState | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => autoStore.get().then((v) => setS(parseAuto(v))).catch(() => {}), []);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); await syncTasks(); } catch (e) { Alert.alert('실패했어요', e instanceof Error ? e.message : String(e)); }
    await load();
    setBusy(false);
  };
  const saveNow = async () => {
    const r = await autoBackup(true);
    if (r === 'saved') Alert.alert('폴더에 저장했어요', '앞으로 하루 한 번, 바뀐 게 있을 때 저장해요.');
    else if (r === 'empty') Alert.alert('아직 저장할 내용이 없어요', '할 일이나 메모가 생기면 자동으로 시작해요.');
    else if (r === 'failed') Alert.alert('폴더에 저장하지 못했어요', '다른 폴더를 골라 주세요.');
  };
  const pick = () => { void run(async () => { if (await pickAutoFolder(autoStore)) await saveNow(); }); };
  return (
    <>
      <ThemedText type="smallBold">{`자동 백업 · ${s ? (s.err ? '실패' : '켜짐') : '꺼짐'}`}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {s
          ? s.err ? '폴더에 저장하지 못했어요. 폴더를 지웠거나 옮겼다면 다시 골라 주세요.' : `${folderName(s.uri)} · ${s.at ? `마지막 ${new Date(s.at).toLocaleString('ko-KR')}` : '아직 저장 전'}`
          : `폴더를 한 번 골라 두면 하루 한 번 저장하고 최근 ${KEEP}개만 남겨요. 다운로드 폴더 자체는 안드로이드가 막으니 그 안이나 문서 안에 새 폴더를 만들어 고르세요.`}
      </ThemedText>
      <Button title={s ? '지금 폴더에 저장' : '폴더 고르고 켜기'} disabled={busy} onPress={s ? () => { void run(saveNow); } : pick} />
      {s ? <Button title="폴더 바꾸기" kind="soft" disabled={busy} onPress={pick} /> : null}
      {s ? <Button title="자동 백업 끄기" kind="soft" disabled={busy} onPress={() => { void run(async () => { await stopAuto(autoStore); }); }} /> : null}
    </>
  );
}
