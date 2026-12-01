        {!live && <View ref={mg.kind==='pong'?undefined:anchorRef} collapsable={false} onLayout={measure}>
          {mg.kind==='pong' ? <PongRoundOutcome ctx={ctx} winner={mg.winner_side} reason={resultReason} reward={translate("+2 puan")} /> :
          <RoundOutcome ctx={ctx} winner={social?null:mg.winner_side} title={social?translate('Grup seçimini yaptı'):undefined} reason={resultReason} reward={translate("+2 puan")} compact={mg.kind==='math_guess'}
            nextLabel={mg.kind==='math_guess' && mathIndex<(mg.math_state?.count??1) ? translate("Sıradaki soru") : translate("Sıradaki aşamaya geç")}
            onContinue={me.is_host ? continueGame : undefined}
            disabled={!continueReady || busy || data.room.paused} busy={busy}>
            {mg.kind==='math_guess' && mathGame}
            {mg.kind==='math_guess' && !mg.winner_side && me.is_host && <Btn title={translate('Yeni soru ile tekrar oyna')} tone="ghost" disabled={busy||data.room.paused} onPress={async()=>{if(busy)return;setBusy(true);try{await api.replayMathTie(mg.id);}catch(e){show((e as Error).message,'error');}finally{setBusy(false);}}}/>}
            {social && <SocialGuess ctx={ctx} prompt={mg.prompt??''} live={false} entriesCount={entries.length} mineTarget={mine?.target_player_id??null} tap={tap} busy={busy}/>}
            {mg.kind==='survivor_memory' && (['A','B'] as const).map(side=><Text key={side} style={{color:teamColor(side),fontSize:16}}>{teamName(side)} · {mg.survivor_state?.[side]?.finished_ms!=null ? format('{0} sn',(mg.survivor_state[side].finished_ms/1000).toFixed(2)) : translate('Tamamlayamadı')}</Text>)}
          </RoundOutcome>}
        </View>}