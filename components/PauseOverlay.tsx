import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../lib/api';
import { translate } from '../lib/i18n';
import { colors } from '../lib/theme';
import type { Ctx } from '../lib/types';
import { Btn, Card, Muted, RoomExitButton, Text, Title } from './ui';

export function PauseOverlay({ ctx }: { ctx: Ctx }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <View style={styles.overlay} accessibilityViewIsModal>
    <Card style={styles.card}>
      <Ionicons name="pause-circle-outline" size={42} color={colors.mint}/>
      <Title size={28}>{translate('Oyun duraklatıldı')}</Title>
      <Muted style={styles.message}>{translate('Süre ve oyun bekliyor. Hazır olduğunuzda devam edebilirsiniz.')}</Muted>
      {ctx.me.is_captain ? <Btn title={translate('Oyuna devam et')} loading={busy} disabled={busy} onPress={async () => {
        setBusy(true);setError('');
        try { await api.togglePause(ctx.data.room.id); }
        catch (e) { setError((e as Error).message); }
        finally { setBusy(false); }
      }}/> : <Muted style={styles.message}>{translate('Kaptanlardan birinin devam ettirmesi bekleniyor.')}</Muted>}
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}><Muted>{translate('Odadan Ayrıl')}</Muted><RoomExitButton onExit={ctx.exitRoom}/></View>
      {!!error && <Text accessibilityRole="alert" style={{color:colors.red}}>{error}</Text>}
    </Card>
  </View>;
}
const styles=StyleSheet.create({
  overlay:{position:'absolute',top:0,left:0,right:0,bottom:0,zIndex:100,backgroundColor:'rgba(6,14,24,0.94)',alignItems:'center',justifyContent:'center',padding:20},
  card:{width:'100%',maxWidth:460,gap:18,alignItems:'stretch'},
  message:{fontSize:15,lineHeight:23},
});
