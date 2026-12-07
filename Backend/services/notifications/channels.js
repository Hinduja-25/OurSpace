// Delivery channels for notifications. Every notification is stored in
// MongoDB first (the in-app inbox); channels then deliver it elsewhere.
//
// A channel is { name, deliver(event) } where event is one of:
//   { kind: "created",  userId, notification, unreadCount }  new or refreshed
//   { kind: "updated",  userId, notification, unreadCount }  read, or its action was decided
//   { kind: "deleted",  userId, notificationId, unreadCount }
//   { kind: "readAll",  userId, unreadCount }
//
// The Socket.IO channel (realtime/notifications.js) pushes every event to the
// user's open tabs. An email or browser-push channel would register here too,
// typically acting only on "created" events of the types it cares about.

const channels = new Map();

export const registerChannel = (channel) => {
  if (!channel?.name || typeof channel.deliver !== "function") {
    throw new Error("A notification channel needs a name and a deliver function");
  }
  channels.set(channel.name, channel);
  return () => channels.delete(channel.name);
};

// A failing channel never breaks the action that caused the notification,
// nor the other channels.
export const dispatch = async (event) => {
  await Promise.all(
    [...channels.values()].map(async (channel) => {
      try {
        await channel.deliver(event);
      } catch (error) {
        console.error(`Notification channel "${channel.name}" failed:`, error.message);
      }
    })
  );
};

export const channelNames = () => [...channels.keys()];
