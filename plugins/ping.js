export default {
  command: ["ping"],
  async run({ msg, reply }) {
    const jeda = Math.max(0, Date.now() - Number(msg.messageTimestamp) * 1000);
    await reply(`Pong! ${jeda} ms`);
  }
};
