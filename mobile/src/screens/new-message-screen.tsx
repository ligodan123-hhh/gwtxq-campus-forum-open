import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { RelationshipItem } from "@/api/types";
import { ContactPicker } from "@/components/contact-picker";
import { toast } from "@/components/feedback";
import { useStartConversation } from "@/hooks/queries";
import type { RootStackParamList } from "@/navigation/types";

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function NewMessageScreen() {
  const navigation = useNavigation<Nav>();
  const start = useStartConversation();

  const handlePick = useCallback(
    async (contact: RelationshipItem) => {
      try {
        const res = await start.mutateAsync(contact.userId);
        if (res.requestStatus === "pending") {
          navigation.replace("Conversation", {
            conversationId: res.id,
            title: contact.nickname,
          });
          // The first message lands in the recipient's message requests.
          toast("对方关注你后消息会直接送达，在此之前会进入对方的消息请求。", "success");
        } else {
          navigation.replace("Conversation", { conversationId: res.id, title: contact.nickname });
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "对方的隐私设置可能暂时不允许陌生人私信。";
        toast(message, "error");
      }
    },
    [navigation, start],
  );

  return (
    <View style={styles.flex}>
      <ContactPicker onPick={handlePick} busyId={start.isPending ? start.variables : null} />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1, backgroundColor: "transparent" } });
