export const KAFKA_LESSONS: { id: string; title: string; text: string[]; exercise: string }[] = [
  {
    id: 'log',
    title: '1. Tópico é um diário, não uma fila',
    text: [
      'Um tópico guarda mensagens em ordem e não apaga quando alguém lê. Cada mensagem recebe um número, o offset.',
      'Como a leitura não remove nada, vários sistemas leem o mesmo tópico, cada um no seu ritmo, e dá para reler do começo. As mensagens saem só quando vence o prazo de retenção.'
    ],
    exercise: 'Envie 3 mensagens no simulador e veja os offsets crescerem dentro de cada partição.'
  },
  {
    id: 'partition',
    title: '2. Partição é o que dá escala',
    text: [
      'O tópico é dividido em partições. Cada uma é um diário separado, que pode ficar em outro servidor.',
      'A ordem só é garantida dentro de uma partição. Entre partições, não existe ordem.'
    ],
    exercise: 'Com 3 partições e sem chave, envie 6 mensagens. Elas se espalham.'
  },
  {
    id: 'key',
    title: '3. A chave decide a partição',
    text: [
      'Mensagens com a mesma chave caem sempre na mesma partição. Por isso a chave define o que precisa ficar em ordem.',
      'Em pedidos, usar o id do pedido como chave garante que "criado" venha antes de "pago". Uma chave que se repete demais sobrecarrega uma partição só.',
      'Aumentar o número de partições muda o destino das chaves. Escolha com folga no começo.'
    ],
    exercise:
      'Envie várias mensagens com a chave pedido-1 e veja que todas ficam juntas. Depois mude a chave.'
  },
  {
    id: 'group',
    title: '4. Grupo divide o trabalho',
    text: [
      'Consumidores com o mesmo nome de grupo dividem as partições. Cada partição é lida por um só consumidor do grupo.',
      'Se houver mais consumidores do que partições, sobra gente parada. Grupos diferentes recebem todas as mensagens, cada um por si.'
    ],
    exercise: 'Coloque 3 partições e 4 consumidores: um deles fica sem nada para ler.'
  },
  {
    id: 'lag',
    title: '5. Offset confirmado e atraso',
    text: [
      'O grupo salva até onde já processou. Se o consumidor cair, outro continua dali.',
      'Quem confirma depois de processar pode repetir mensagens após uma queda. Por isso o consumidor precisa aguentar receber a mesma mensagem duas vezes.',
      'Atraso é a distância entre o fim do tópico e o offset confirmado. Atraso que só cresce significa que falta consumidor ou que o processamento está lento.'
    ],
    exercise: 'Conecte o seu Kafka na aba ao lado e olhe o atraso de cada grupo.'
  }
]
