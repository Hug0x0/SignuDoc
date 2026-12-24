// Brazilian Portuguese signer catalogue. English keys are the source.
//
// Every key is translated except the built-in disclosure sections
// (disclosure.<section>.heading/text): as with Spanish, only the English
// legal starting text ships, and an administrator writes the Portuguese
// disclosure under Settings, Organization. i18n.test.ts checks that nothing
// else is missing, so a signer never falls back to English by accident.
//
// The consent statement and the privacy notice are a starting point only:
// the install's administrator remains responsible for what signers agree to
// and should have them reviewed.

import type { Message, SignerMessageKey } from "./i18n.ts";

export const ptBR: Partial<Record<SignerMessageKey, Message>> = {
  "approval.intro":
    "{sender} pede que você revise “{title}” e o aprove ou rejeite. Você não precisa preencher nada, e nada seu é adicionado ao documento.",
  "approval.invitation.subject": "{sender} pediu sua aprovação em “{title}”",
  "approval.cta": "Revisar e aprovar ou rejeitar o documento",
  "approval.ctaText": "Revise e aprove ou rejeite o documento aqui:",
  "approval.noAccount": "Você não precisa de uma conta {product} para aprovar.",
  "approval.reminder.auto.subject":
    "Lembrete: {sender} está aguardando sua aprovação em “{title}”",
  "approval.reminder.manual.subject":
    "{sender} enviou um lembrete para você aprovar “{title}”",
  "approval.reminder.auto.intro":
    "{sender} ainda está aguardando sua aprovação em “{title}”, enviado pelo {product}.",
  "approval.reminder.manual.intro":
    "{sender} enviou um lembrete para você aprovar “{title}” pelo {product}.",
  "approval.done": "Sua aprovação de “{title}” foi registrada.",
  "approval.reject": "Rejeitar",
  "approval.approve": "Aprovar",
  "approval.role": "Aprovador",
  "approval.rejected.title": "Você rejeitou este documento",
  "approval.rejected.description":
    "Sua rejeição foi registrada e o remetente foi avisado. Nenhuma outra ação é necessária, e este link não abre mais o documento.",
  "approval.finish.description":
    "Você está aprovando “{title}”, enviado por {sender}.",
  "approval.finish.title": "Aprovar este documento?",
  "approval.finish.confirm":
    "Ao clicar em Aprovar, você confirma que revisou este documento e o aprova. Sua aprovação fica registrada na trilha de auditoria e no certificado. Você não coloca nenhuma assinatura no documento.",
  "approval.approving": "Aprovando...",
  "approval.consent.description":
    "{sender} enviou “{title}” para você revisar e aprovar eletronicamente.",
  "approval.consent.title": "Antes de aprovar",
  "approval.reject.description":
    "O remetente ({sender}) será avisado de que você rejeitou o documento. Isso encerra o envelope para todos e não pode ser desfeito.",
  "approval.reject.title": "Rejeitar este documento?",
  "approval.rejecting": "Rejeitando...",
  "certificate.signersApprovers": "Signatários e aprovadores",
  "certificate.approverNote":
    "Os aprovadores revisaram o documento e o aprovaram ou rejeitaram. Eles não assinaram e nada deles foi inserido no documento.",
  "certificate.approvals": "Aprovações",
  "certificate.approvedBy": "Aprovado por {who} em {date}",
  "certificate.rejectedBy": "Rejeitado por {who} em {date}{reason}",
  "certificate.approvedAt": "Aprovado em {date}",
  "certificate.rejectedAt": "Rejeitado em {date}",
  "certificate.approvalWaiting": "Aguardando aprovação",
  "certificate.approvalWaitingVoided":
    "Aguardando aprovação quando o envelope foi anulado",
  "certificate.approvalWaitingDeclined":
    "Aguardando aprovação quando o envelope foi recusado",
  "certificate.approvedIp": "Aprovado a partir do IP {ip}",
  "live.remaining": {
    one: "{count} campo obrigatório restante",
    other: "{count} campos obrigatórios restantes",
  },
  "email.voided.signedNote":
    "O processo de assinatura foi cancelado, então o documento que você assinou não será concluído. Nenhuma outra ação é necessária.",
  "email.ctaText": "Revise e assine o documento aqui:",
  "privacy.lastUpdated": "Última atualização em {date}",
  "state.completed.title": "Este envelope foi concluído",
  "state.completed.body":
    "Todos assinaram este documento. Nenhuma outra ação é necessária.",
  "certificate.title": "Certificado de Conclusão SignuDoc",
  "certificate.auditTitle": "Certificado de Auditoria SignuDoc",
  "certificate.id": "ID do envelope: {value}",
  "certificate.document": "Título do documento: {value}",
  "certificate.source": "PDF de origem: {value}",
  "certificate.sourceHash": "Hash do documento de origem: {value}",
  "certificate.signedHash": "SHA-256 do documento assinado: {value}",
  "certificate.auditHash":
    "Impressão digital da trilha de auditoria (SHA-256): {value}",
  "certificate.status": "Situação: {value}",
  "certificate.signers": "Signatários",
  "certificate.parallel":
    "Signatários com o mesmo número foram convidados a assinar ao mesmo tempo. Cada número começou depois que todos do número anterior assinaram.",
  "certificate.cc": "Destinatários em cópia",
  "certificate.ccNote":
    "Receberam uma cópia do documento concluído. Não o assinaram.",
  "certificate.events": "Eventos de auditoria",
  "certificate.check": "Como verificar este registro",
  "certificate.checkBody":
    "O documento assinado e este certificado são selados, cada um, com uma assinatura digital. Um leitor de PDF só mostra o selo como válido se o arquivo não tiver sido alterado desde a selagem. Os valores SHA-256 acima também podem ser conferidos na página Verificar deste site.",
  "certificate.completed": "Concluído",
  "certificate.declined": "Recusado",
  "certificate.voided": "Anulado",
  "certificate.sent": "Enviado",
  "certificate.draft": "Rascunho",
  "certificate.completedAt": "Concluído em",
  "certificate.declinedAt": "Recusado em",
  "certificate.voidedAt": "Anulado em",
  "certificate.recordedAt": "Registrado em",
  "certificate.signedAt": "Assinado em {date}",
  "certificate.signerDeclinedAt": "Recusado em {date}",
  "certificate.waitingVoided":
    "Aguardando assinatura quando o envelope foi anulado",
  "certificate.waitingDeclined":
    "Aguardando assinatura quando o envelope foi recusado",
  "certificate.waiting": "Aguardando assinatura",
  "certificate.notReached": "Não alcançado",
  "certificate.language": "Idioma: {language}",
  "certificate.statement": "Declaração de consentimento: {statement}",
  "certificate.identified": "Identificado por: {methods}",
  "certificate.link": "posse do link de assinatura enviado por e-mail",
  "certificate.agreed":
    "Concordou em usar documentos e assinaturas eletrônicos em {date}{version}",
  "certificate.version": " (aviso {version})",
  "certificate.adopted": "Forma da assinatura adotada: {methods}",
  "certificate.ip": "Assinado a partir do IP {ip}",
  "certificate.qualified": "uma assinatura eletrônica qualificada",
  "certificate.advanced": "uma assinatura eletrônica avançada",
  "certificate.through": " por meio de {provider}",
  "certificate.provider":
    "Assinado com {level}{provider}{method}; a assinatura está no PDF assinado",
  "certificate.issuer": ", emitido por {issuer}",
  "certificate.serial": ", número de série {serial}",
  "certificate.validTo": ", válido até {date}",
  "certificate.signingCertificate":
    "Certificado de assinatura: {subject}{issuer}{serial}{validTo}",
  "certificate.timestamp":
    "A assinatura tem um carimbo do tempo de um serviço de carimbo do tempo",
  "certificate.anotherSite": "outro site",
  "certificate.apiKey": " pela chave de API “{key}”",
  "certificate.embedded":
    "um link de assinatura entregue ao aplicativo em {origin}{key} (assinatura incorporada; a identificação do signatário ficou a cargo desse aplicativo)",
  "certificate.method.typed": "digitada",
  "certificate.method.drawn": "desenhada",
  "certificate.method.uploaded": "enviada como imagem",
  "certificate.auth.access_code": "código de acesso fornecido pelo remetente",
  "certificate.auth.account":
    "conta própria, com endereço de e-mail e senha para abri-la",
  "certificate.auth.email_code": "código de uso único enviado por e-mail",
  "certificate.reauth":
    "endereço de e-mail e senha informados novamente para assinar",
  "error.completeRequired":
    "Preencha todos os campos obrigatórios antes de concluir.",
  "error.credentials.identityNotConfirmed":
    "Sua conta não pode assinar este documento agora: um administrador precisa confirmar sua identidade, e seu endereço de e-mail precisa estar confirmado. Fale com o remetente ou com um administrador.",
  "error.credentials.locked":
    "Esta conta está bloqueada para assinatura após {attempts} senhas incorretas. Peça a um administrador para desbloqueá-la.",
  "error.credentials.signerNameMismatch":
    "Este link de assinatura foi enviado com um nome diferente do nome confirmado da sua conta. As assinaturas Part 11 são feitas no nome confirmado, então este convite não pode ser assinado. Peça ao remetente que anule este envelope informando um motivo e envie um novo no seu nome confirmado.",
  "error.credentials.wrongMany":
    "O endereço de e-mail ou a senha não estão corretos. Restam {count} tentativas antes de a conta ser bloqueada para assinatura.",
  "error.credentials.wrongOne":
    "O endereço de e-mail ou a senha não estão corretos. Resta {count} tentativa antes de a conta ser bloqueada para assinatura.",
  "error.disclosureChanged":
    "O aviso foi alterado. Recarregue a página para ler a versão atual.",
  "error.documentChanged":
    "O documento foi alterado enquanto você assinava. Abra seu link de assinatura novamente.",
  "error.drawnEmpty": "A imagem da assinatura desenhada está vazia.",
  "error.drawnMustBePng":
    "Assinaturas desenhadas devem ser enviadas como imagens PNG.",
  "error.drawnTooLarge": "A imagem da assinatura desenhada é grande demais.",
  "error.dropdownEntry": "Escolha uma das opções listadas em cada lista.",
  "error.envelopeChangedWhileDeclining":
    "Este envelope foi alterado enquanto você recusava. Abra seu link de assinatura novamente.",
  "error.fieldOnce": "Cada campo só pode ser enviado uma vez.",
  "error.fieldSaveFailed":
    "Não foi possível salvar um ou mais valores dos campos.",
  "error.finalizeFailed": "Não foi possível finalizar este envelope concluído.",
  "error.linkInactive": "Este link de assinatura não está mais ativo.",
  "error.needConsent":
    "Concorde em usar documentos e assinaturas eletrônicos antes de assinar.",
  "error.nextSignerActivate":
    "Não foi possível ativar o próximo signatário deste envelope.",
  "error.noCodeNeeded": "Nenhum código é necessário para este link.",
  "error.noFieldsAssigned":
    "Nenhum campo para assinatura foi atribuído a este signatário.",
  "error.notProviderSigned":
    "Este documento não é assinado por meio de um provedor de assinatura.",
  "error.numberEntry": "Informe um número, como 1250 ou 12.5.",
  "error.part11NoAccount":
    "Este documento foi enviado para assinaturas Part 11, mas não tem uma conta ou um significado para você. Peça ao remetente para enviá-lo novamente.",
  "error.providerRequired":
    "Este documento é assinado com um certificado em seu próprio nome. Continue pela página de assinatura.",
  "error.radioTooMany":
    "Escolha apenas uma opção em cada grupo de botões de opção.",
  "error.sessionEnded": "Esta sessão de assinatura terminou.",
  "error.sourceMissing":
    "O documento de origem deste envelope não foi encontrado.",
  "error.codeExpired": "Esse código expirou. Envie um novo.",
  "error.codeWrong": "Esse código não está correto.",
  "error.checkNotNeeded": "Esta verificação não é necessária.",
  "error.enterCredentials":
    "Informe seu endereço de e-mail e sua senha para assinar.",
  "field.canvas.checkbox": "Caixa de seleção",
  "field.canvas.date": "Data",
  "field.canvas.dropdown": "Escolher",
  "field.canvas.fallback": "Campo",
  "field.canvas.initials": "Rubricar",
  "field.canvas.name": "Nome",
  "field.canvas.number": "Número",
  "field.canvas.radio": "Opção",
  "field.canvas.signature": "Assinar",
  "field.canvas.text": "Texto",
  "field.label.checkbox": "Caixa de seleção",
  "field.label.date": "Data",
  "field.label.dropdown": "Escolha uma opção",
  "field.label.fallback": "Campo",
  "field.label.initials": "Rubrique aqui",
  "field.label.name": "Nome",
  "field.label.number": "Informe um número",
  "field.label.radio": "Opção",
  "field.label.signature": "Assine aqui",
  "field.label.text": "Digite o texto",
  "field.noun.initials": "rubrica",
  "field.noun.signature": "assinatura",
  "field.summary.checkbox": "Caixa de seleção",
  "field.summary.date": "Data",
  "field.summary.dropdown": "Lista suspensa",
  "field.summary.fallback": "Campo",
  "field.summary.initials": "Rubrica",
  "field.summary.name": "Nome",
  "field.summary.number": "Número",
  "field.summary.radio": "Escolha",
  "field.summary.signature": "Assinatura",
  "field.summary.text": "Campo de texto",
  "consentDialog.agree": "Concordar e continuar",
  "consentDialog.checkboxAria":
    "Concordo em usar documentos e assinaturas eletrônicos",
  "consentDialog.description":
    "{sender} enviou “{title}” para você assinar eletronicamente.",
  "consentDialog.saveError": "Não foi possível salvar sua concordância agora.",
  "consentDialog.title": "Antes de assinar",
  "declineDialog.cancel": "Cancelar",
  "declineDialog.declineToSign": "Recusar assinatura",
  "declineDialog.declining": "Recusando...",
  "declineDialog.description":
    "O remetente ({sender}) será avisado de que você recusou. Isso não pode ser desfeito.",
  "declineDialog.reason": "Motivo (opcional)",
  "declineDialog.reasonPlaceholder":
    "Gostaria de discutir alguns termos antes...",
  "declineDialog.title": "Recusar a assinatura?",
  "disclosure.contactAt": "{sender}, pelo contato {contact}",
  "disclosure.consent":
    "Li o aviso acima, consigo abrir e salvar arquivos PDF neste dispositivo e concordo em usar documentos e assinaturas eletrônicos para este documento.",
  "done.closeTab": "Você pode fechar esta aba.",
  "download.expired.title": "Este link de download expirou",
  "download.expired.description":
    "Os links de download funcionam por tempo limitado. Você pode receber novos links no endereço de e-mail para o qual este documento foi enviado.",
  "download.renew.error": "Não foi possível enviar novos links agora.",
  "download.renew.sent": "Novos links estão a caminho de {email}.",
  "download.renew.sending": "Enviando...",
  "download.renew.button": "Enviar novos links de download por e-mail",
  "state.embedExpired":
    "Peça um novo link de assinatura ao aplicativo que você está usando.",
  "done.emailComing":
    "Você receberá um e-mail com o documento assinado quando todas as partes tiverem assinado.",
  "done.fallbackTitle": "este documento",
  "done.recorded": "Sua assinatura de “{title}” foi registrada.",
  "done.title": "Pronto, tudo certo.",
  "email.code.line": "Seu código para abrir “{title}” no {product} é:",
  "email.code.subject": "Seu código para “{title}”",
  "email.code.valid":
    "Ele vale por {minutes} minutos. Se você não acabou de abrir um link de assinatura, ignore este e-mail.",
  "email.completion.attached":
    "O documento concluído e o certificado estão anexados. Guarde-os: são a sua cópia do acordo.",
  "email.completion.copyLine": "{sender} pediu que você recebesse uma cópia.",
  "email.completion.fromSender":
    "“{title}”, enviado por {sender}, foi totalmente assinado no {product}.",
  "email.completion.linksHeading":
    "Links de download (disponíveis por {days} dias; um link expirado oferece o envio de um novo):",
  "email.completion.linksNote":
    "Os links de download ficam disponíveis por {days} dias. Um link expirado oferece o envio de um novo.",
  "email.completion.ready":
    "O documento concluído e o certificado estão prontos.",
  "email.completion.subject": "“{title}” foi totalmente assinado",
  "email.cta": "Revisar e assinar o documento",
  "email.deadlineLine": "Esta solicitação expira em {date}.",
  "email.downloadCertificate": "Baixar certificado",
  "email.downloadRedactedCertificate": "Baixar certificado com dados ocultados",
  "email.downloadSigned": "Baixar PDF assinado",
  "email.footer.contact": "Contato",
  "email.footer.privacyNotice": "Aviso de privacidade",
  "email.footer.privacyPolicy": "Política de Privacidade",
  "email.footer.questions": "Dúvidas? Entre em contato com {address}.",
  "email.footer.sentByOrg": "Enviado por {organization} usando o {product}.",
  "email.footer.sentByProduct": "Enviado usando o {product}.",
  "email.footer.terms": "Termos de Serviço",
  "email.greeting": "Olá, {name},",
  "email.invitation.sent":
    "{sender} enviou “{title}” para você pelo {product}.",
  "email.invitation.subject": "{sender} pediu sua assinatura em “{title}”",
  "email.newestLink":
    "Se você receber um link de convite ou de lembrete mais recente, use o mais novo.",
  "approval.part11Account":
    "Você precisará informar o e-mail e a senha da sua própria conta {product} para aprovar.",
  "email.part11Account":
    "Você precisará informar o e-mail e a senha da sua própria conta {product} para assinar.",
  "email.sharedAddressLine":
    "Este link é somente para {name}. Qualquer outra pessoa que compartilhe este endereço de e-mail recebe o próprio link.",
  "email.subjectForSigner": "Para {name}: {subject}",
  "email.noAccount": "Você não precisa de uma conta {product} para assinar.",
  "email.reminder.auto.intro":
    "{sender} ainda está aguardando sua assinatura em “{title}”, enviado pelo {product}.",
  "email.reminder.auto.subject":
    "Lembrete: {sender} está aguardando sua assinatura em “{title}”",
  "email.reminder.manual.intro":
    "{sender} enviou um lembrete para você assinar “{title}” pelo {product}.",
  "email.reminder.manual.subject":
    "{sender} enviou um lembrete para você assinar “{title}”",
  "email.renewal.keep":
    "Baixe e guarde os arquivos: eles são a sua cópia do registro.",
  "email.renewal.line":
    "Aqui estão novos links de download para “{title}” no {product}. Eles funcionam por {days} dias.",
  "email.renewal.subject": "Novos links de download para “{title}”",
  "email.text.certificateLabel": "Certificado",
  "email.text.redactedCertificateLabel": "Certificado com dados ocultados",
  "email.text.signedPdfLabel": "PDF assinado",
  "email.voided.body": "{sender} anulou “{title}” no {product}.",
  "email.voided.note":
    "O processo de assinatura foi cancelado. Nenhuma outra ação é necessária.",
  "email.voided.subject": "“{title}” foi anulado por {sender}",
  "finishDialog.advanced":
    "Este documento pede uma assinatura eletrônica avançada, feita com um certificado em seu próprio nome.",
  "finishDialog.back": "Voltar",
  "finishDialog.confirmMeaning":
    "Confirmo este significado. Meu nome, a data e a hora, e este significado serão impressos com a minha assinatura.",
  "finishDialog.confirmMeaningAria":
    "Confirmo o significado da minha assinatura",
  "finishDialog.continueToProvider": "Continuar para {provider}",
  "finishDialog.description":
    "Você está assinando “{title}”, enviado por {sender}.",
  "finishDialog.emailAddress": "Endereço de e-mail",
  "finishDialog.enterCredentials":
    "Informe o endereço de e-mail e a senha da sua conta para assinar.",
  "finishDialog.finishing": "Concluindo...",
  "finishDialog.finishSigning": "Concluir assinatura",
  "finishDialog.meaningOfSignature": "Significado da sua assinatura",
  "finishDialog.password": "Senha",
  "finishDialog.plainConfirm":
    "Ao clicar em Concluir, você confirma que sua assinatura eletrônica tem a intenção de vincular você a este documento.",
  "finishDialog.preparing": "Preparando...",
  "finishDialog.providerSteps":
    "Em seguida, {provider} pede que você confirme sua identidade e aprove a assinatura. Ao terminar, você volta para cá. Ao continuar, você confirma que sua assinatura tem a intenção de vincular você a este documento.",
  "finishDialog.qualified":
    "Este documento pede uma assinatura eletrônica qualificada, feita com um certificado em seu próprio nome.",
  "finishDialog.title": "Concluir a assinatura?",
  "footer.eSignatures": "Assinaturas eletrônicas",
  "footer.eSignaturesLong": "Para que serve",
  "footer.poweredBy": "Desenvolvido com {name}",
  "footer.privacy": "Privacidade",
  "footer.privacyLong": "Política de Privacidade",
  "footer.privacyNotice": "Aviso de privacidade",
  "footer.terms": "Termos",
  "footer.termsLong": "Termos de Serviço",
  "live.allComplete": "Todos os campos obrigatórios preenchidos",
  "live.assignedFields": "Campos atribuídos",
  "live.canvasClearedMany": "Área de desenho limpa {count} vezes",
  "live.canvasClearedOne": "Área de desenho limpa uma vez",
  "live.answerTooLong":
    "Esta resposta é longa demais para caber no seu campo no documento. Reduza-a para {max} caracteres ou menos.",
  "live.tickTheBox": "Marque a caixa",
  "consentDialog.disclosureRegion":
    "Aviso sobre registros e assinaturas eletrônicos",
  "field.summary.checkboxes": "Caixas de seleção",
  "live.groupProgress": "{rule} · {count} marcadas",
  "live.noFieldsOnPage": "Nenhum campo nesta página",
  "modal.rememberSignature": "Salvar esta assinatura na minha conta",
  "modal.savedAlt": "Sua assinatura salva",
  "modal.savedNote":
    "Mantida da sua última assinatura com este endereço de e-mail.",
  "modal.savedTab": "Salva",
  "modal.uploadChoose": "Escolher uma imagem da assinatura",
  "modal.uploadHint":
    "Uma foto ou digitalização da sua assinatura, com tinta escura em papel claro",
  "modal.uploadReadError":
    "Não conseguimos ler esta imagem. Escolha outro arquivo.",
  "modal.uploadTab": "Enviar",
  "modal.uploadedAlt": "Assinatura enviada",
  "selection.all": "Marque todas as caixas",
  "selection.atLeast": {
    one: "Marque pelo menos {count} caixa",
    other: "Marque pelo menos {count} caixas",
  },
  "selection.atMost": {
    one: "Marque no máximo {count} caixa",
    other: "Marque no máximo {count} caixas",
  },
  "selection.exactly": {
    one: "Marque exatamente {count} caixa",
    other: "Marque exatamente {count} caixas",
  },
  "selection.problem": "{rule} em cada grupo de caixas de seleção.",
  "live.checked": "Marcado",
  "live.chooseOne": "Escolha uma opção",
  "live.currentSigner": "Signatário atual",
  "live.currentSignerView": "Visão do signatário atual",
  "live.defaultDeclineError":
    "Não conseguimos registrar sua recusa agora. Recarregue a página ou peça um novo link de assinatura ao remetente.",
  "live.defaultSubmitError":
    "Não conseguimos concluir a assinatura agora. Recarregue a página ou peça um novo link de assinatura ao remetente.",
  "live.decline": "Recusar",
  "live.declineConfirm.description":
    "Sua recusa foi registrada. Nenhuma outra ação é necessária, e este link não abre mais o documento.",
  "live.declineConfirm.title": "Você recusou a assinatura",
  "live.documentPage": "Página do documento",
  "live.downloadPdf": "Baixar PDF",
  "live.enterANumber": "Informe um número",
  "live.enterText": "Digite o texto",
  "live.fieldOnPage": "{label} · Página {page}",
  "live.finish": "Concluir",
  "live.fromSender": "De {sender}",
  "live.lockedFieldsNote":
    "Os valores de signatários anteriores continuam visíveis, mas bloqueados. Só os campos atribuídos a você são interativos.",
  "live.lockedValues": "Valores bloqueados visíveis",
  "live.manyRemaining": "{count} campos obrigatórios restantes",
  "live.noAnswer": "Sem resposta",
  "live.noFieldsBody":
    "Navegue entre as páginas para revisar os campos atribuídos a você e os valores já preenchidos por signatários anteriores.",
  "live.noFieldsTitle": "Nenhum campo do signatário nesta página",
  "live.notANumber": "Não é um número",
  "live.numberWarning":
    "Um campo numérico marcado em vermelho não contém um número. {message}",
  "live.oneRemaining": "{count} campo obrigatório restante",
  "live.optional": "Opcional",
  "live.done": "Concluir",
  "live.pageOf": "Página {page} de {count}",
  "live.previousPage": "Página anterior",
  "live.nextPage": "Próxima página",
  "live.readyToFinish": "Pronto para concluir",
  "live.tapToSign": "Toque para assinar",
  "live.tooManyBoxes":
    "Há caixas demais marcadas em um grupo de caixas destacado em vermelho. {rule}",
  "live.numberBoxFull":
    "Um campo numérico na página {page} está cheio: reduza sua resposta para no máximo {max} caracteres para que ela caiba inteira no documento.",
  "live.textBoxFull":
    "Um campo de texto na página {page} está cheio: reduza sua resposta para no máximo {max} caracteres para que ela caiba inteira no documento.",
  "live.toolbar.manyRemaining": "{count} obrigatórios restantes",
  "live.unchecked": "Desmarcado",
  "meaning.approval.label": "Aprovação",
  "meaning.approval.statement": "Aprovo este documento.",
  "meaning.authorship.label": "Autoria",
  "meaning.authorship.statement": "Sou o autor deste documento.",
  "meaning.responsibility.label": "Responsabilidade",
  "meaning.responsibility.statement":
    "Assumo a responsabilidade por este documento.",
  "meaning.review.label": "Revisão",
  "meaning.review.statement": "Revisei este documento.",
  "modal.addInitials": "Adicione sua rubrica",
  "modal.addSignature": "Adicione sua assinatura",
  "modal.applyInitials": "Aplicar rubrica",
  "modal.applySignature": "Aplicar assinatura",
  "modal.canvasAria": "Área para desenhar a assinatura",
  "modal.cancel": "Cancelar",
  "modal.clear": "Limpar",
  "modal.completedAlt": "{fieldType} preenchida por {signer}",
  "modal.description":
    "Ao assinar, você concorda que esta assinatura eletrônica equivale legalmente à sua assinatura manuscrita.",
  "modal.drawnInitials": "Rubrica desenhada",
  "modal.drawnSignature": "Assinatura desenhada",
  "modal.drawPrompt": "Desenhe com o mouse ou o dedo",
  "modal.drawTab": "Desenhar",
  "modal.initialsPreviewAlt": "Prévia da rubrica",
  "modal.rendered": "Exibida em estilo de assinatura",
  "modal.signaturePreviewAlt": "Prévia da assinatura",
  "modal.typeInitials": "Digitar rubrica",
  "modal.typeInitialsPlaceholder": "Digite sua rubrica",
  "modal.typeSignature": "Digitar assinatura",
  "modal.typeSignaturePlaceholder": "Digite sua assinatura",
  "modal.typeTab": "Digitar",
  "pills.complete": "Preenchido",
  "pills.fixThis": "Corrigir",
  "pills.required": "Obrigatório",
  "privacy.basis.body":
    "Para permitir que você revise e assine o documento, para entregar cópias e para manter a prova de quem assinou o quê e quando. A base legal é a adoção de medidas para celebrar ou executar um contrato do qual você faz parte (Artigo 6(1)(b) do GDPR), o interesse legítimo da organização em poder comprovar o acordo (Artigo 6(1)(f)) e qualquer obrigação legal de manter registros (Artigo 6(1)(c)).",
  "privacy.basis.heading": "Por que e com qual base legal",
  "privacy.collected.emails":
    "Registros dos e-mails enviados a você sobre o documento.",
  "privacy.collected.entries":
    "O que você informa: sua assinatura ou rubrica (digitada ou desenhada), datas, textos e caixas de seleção, ou o motivo da sua recusa.",
  "privacy.collected.evidence":
    "Provas da assinatura: quando você abriu, concordou e assinou, seu endereço IP, a descrição que o seu navegador faz de si mesmo e as verificações pelas quais você passou (como um código enviado por e-mail).",
  "privacy.collected.heading": "O que é coletado",
  "privacy.collected.name":
    "Seu nome e endereço de e-mail, informados pelo remetente.",
  "privacy.description":
    "Como suas informações são usadas quando você assina um documento aqui.",
  "privacy.fallbackOrganization": "A organização que opera este site",
  "privacy.intro":
    "{organization} usa este site para enviar documentos para assinatura eletrônica. Este aviso informa o que é coletado sobre você quando você assina, por que, e o que você pode fazer a respeito.",
  "privacy.recipients.vercelBlob":
    "As outras partes do documento veem seu nome, e-mail e assinatura. Os serviços que operam este site tratam esses dados para {organization}: o provedor de hospedagem (Vercel), o provedor de banco de dados (como a Neon), o armazenamento de arquivos (Vercel Blob) e o provedor de e-mail (Resend). Alguns estão sediados nos Estados Unidos; quando as informações saem do Espaço Econômico Europeu, elas são protegidas pelo EU-US Data Privacy Framework ou por cláusulas contratuais padrão.",
  "privacy.recipients.vercelStorage":
    "As outras partes do documento veem seu nome, e-mail e assinatura. Os serviços que operam este site tratam esses dados para {organization}: o provedor de hospedagem (Vercel), o provedor de banco de dados (como a Neon), o armazenamento de arquivos configurado para o site e o provedor de e-mail (Resend). Alguns estão sediados nos Estados Unidos; quando as informações saem do Espaço Econômico Europeu, elas são protegidas pelo EU-US Data Privacy Framework ou por cláusulas contratuais padrão.",
  "privacy.recipients.selfHostedBlob":
    "As outras partes do documento veem seu nome, e-mail e assinatura. {organization} hospeda este site junto com seu banco de dados. Os provedores de hospedagem ou de banco de dados que ela usa, o armazenamento de arquivos (Vercel Blob) e o provedor de e-mail (Resend) tratam suas informações em nome dela. Alguns estão sediados nos Estados Unidos; quando as informações saem do Espaço Econômico Europeu, elas são protegidas pelo EU-US Data Privacy Framework ou por cláusulas contratuais padrão.",
  "privacy.recipients.selfHostedLocal":
    "As outras partes do documento veem seu nome, e-mail e assinatura. {organization} hospeda este site e guarda os documentos em seu próprio armazenamento, junto com seu banco de dados. Os provedores de hospedagem ou de banco de dados que ela usa, e o provedor de e-mail (Resend) quando e-mails são enviados, tratam suas informações em nome dela. Se algum desses serviços estiver sediado nos Estados Unidos e as informações saírem do Espaço Econômico Europeu, elas são protegidas pelo EU-US Data Privacy Framework ou por cláusulas contratuais padrão.",
  "privacy.recipients.heading": "Quem mais trata esses dados",
  "privacy.responsible.body":
    "{organization} é responsável pelas suas informações (o “controlador”).",
  "privacy.responsible.contactLead": "Entre em contato pelo endereço",
  "privacy.responsible.contactTail": ".",
  "privacy.responsible.heading": "Quem é o responsável",
  "privacy.responsible.noContact":
    "Entre em contato por meio da pessoa que enviou o documento a você.",
  "privacy.retention.days":
    "Documentos concluídos e suas trilhas de auditoria são excluídos {days} dias após a conclusão.",
  "privacy.retention.drafts":
    "Rascunhos não enviados são excluídos após {days} dias sem alterações.",
  "privacy.retention.heading": "Por quanto tempo é mantido",
  "privacy.retention.untilDeleted":
    "Documentos concluídos e suas trilhas de auditoria são mantidos até que a organização os exclua, pois são prova de um acordo e muitos devem, por lei, ser guardados por anos.",
  "privacy.rights.body":
    "Você pode pedir a {organization} uma cópia das suas informações, a correção delas, a limitação ou a oposição ao seu uso, ou a sua eliminação. Um registro assinado pode ser mantido apesar de um pedido de eliminação enquanto for necessário como prova ou por lei (Artigo 17(3) do GDPR). Você também pode apresentar uma reclamação à autoridade de proteção de dados do lugar onde mora ou trabalha.",
  "privacy.rights.heading": "Seus direitos",
  "privacy.title": "Aviso de privacidade para signatários",
  "providerProblem.cancelled":
    "Você não concluiu a assinatura em {provider}. Nada foi assinado, então você pode tentar novamente.",
  "providerProblem.expired":
    "Sua sessão de assinatura anterior terminou antes de ser concluída. Nada foi assinado, então você pode tentar novamente.",
  "providerProblem.failed":
    "{provider} não conseguiu concluir sua assinatura. Nada foi assinado. Tente novamente ou peça ajuda ao remetente.",
  "providerProblem.name":
    "O certificado com o qual você assinou em {provider} não está no nome para o qual este documento foi enviado. Nada foi assinado. Se o seu nome foi digitado errado, peça ao remetente para corrigi-lo para o nome que consta no seu certificado. Ele pode alterá-lo neste documento, e você receberá um novo link de assinatura.",
  "state.alreadySigned.description":
    "Você já assinou ou aprovou este documento. Nenhuma outra ação é necessária.",
  "state.alreadySigned.title": "Você já concluiu",
  "state.declined.description":
    "Um signatário recusou, ou um aprovador rejeitou, este documento. Nenhuma outra ação é necessária.",
  "state.declined.title": "Este envelope foi recusado",
  "state.error.description":
    "Não conseguimos carregar este documento agora. Recarregue a página ou peça um novo link de assinatura ao remetente.",
  "state.error.title": "Algo deu errado. Tente novamente.",
  "state.expired.description": "Peça um novo link de assinatura ao remetente.",
  "state.expired.title": "Este link expirou",
  "state.voided.description":
    "O remetente cancelou este documento. Nenhuma outra ação é necessária.",
  "state.voided.title": "Este envelope foi anulado",
  "verify.accessCodeHelper":
    "O remetente informou este código a você separadamente, por exemplo, por telefone.",
  "verify.accessCodeLabel": "Código de acesso",
  "verify.accountHelper":
    "Este documento é assinado com sua própria conta aqui. Informe a senha que você usa para entrar.",
  "verify.accountLabel": "Senha",
  "verify.checkError": "Não foi possível verificar o código agora.",
  "verify.tooMany":
    "Tentativas demais. Aguarde antes de tentar novamente ou peça ajuda ao remetente.",
  "verify.unavailable":
    "Este link de assinatura não está mais disponível. Peça um novo link ao remetente.",
  "verify.accountError":
    "Não foi possível confirmar sua identidade. Verifique seu e-mail e sua senha, ou fale com o remetente.",
  "verify.cooldown":
    "Um código já foi enviado para {email} há menos de um minuto, então nenhum novo e-mail foi enviado. Use esse código ou envie um novo quando a contagem regressiva no botão terminar.",
  "verify.resendReady":
    "Um código foi enviado para {email}. Se ele não chegou, você já pode enviar um novo.",
  "verify.resendWait": "Enviar um novo código em {seconds}s",
  "verify.codeSent": "Um código foi enviado para {email}.",
  "verify.continue": "Continuar",
  "verify.emailAddress": "Endereço de e-mail",
  "verify.emailCodeHelper":
    "Enviamos um código de 6 dígitos para o endereço ao qual este documento foi enviado.",
  "verify.emailCodeLabel": "Código recebido por e-mail",
  "verify.emailHelper":
    "O endereço ao qual este documento foi enviado ({email}).",
  "verify.emailMeCode": "Enviar um código por e-mail",
  "verify.intro":
    "{sender} pediu uma verificação antes de você abrir “{title}”.",
  "verify.sendError": "Não foi possível enviar o código agora.",
  "verify.sendNewCode": "Enviar um novo código",
  "verify.step": "Etapa {step} de {total}.",
  "verify.title": "Confirme que é você",
};
