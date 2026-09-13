package com.serenity.forum.config;

import com.serenity.forum.conversation.ConversationDetailDto;
import com.serenity.forum.conversation.ConversationMessageRequest;
import com.serenity.forum.conversation.CreateConversationRequest;
import com.serenity.forum.bookmark.BookmarkService;
import com.serenity.forum.conversation.ConversationService;
import com.serenity.forum.thread.ModerateThreadRequest;
import com.serenity.forum.poll.CreatePollRequest;
import com.serenity.forum.poll.PollDto;
import com.serenity.forum.poll.PollService;
import com.serenity.forum.profilepost.CreateProfilePostRequest;
import com.serenity.forum.profilepost.ProfilePostDto;
import com.serenity.forum.profilepost.ProfilePostService;
import com.serenity.forum.post.PostReactionService;
import com.serenity.forum.post.ReactionType;
import com.serenity.forum.thread.CreateThreadRequest;
import com.serenity.forum.thread.ReplyRequest;
import com.serenity.forum.thread.ThreadAdminService;
import com.serenity.forum.thread.ThreadDetailDto;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Facade the demo data seeder uses to build threads and interactions. It keeps the seeder
 * decoupled from the individual application services it orchestrates.
 */
@Component
public class DemoForumWriter {

    private final ThreadService threadService;
    private final ThreadAdminService threadAdminService;
    private final PostReactionService postReactionService;
    private final PollService pollService;
    private final ConversationService conversationService;
    private final ProfilePostService profilePostService;
    private final BookmarkService bookmarkService;

    public DemoForumWriter(ThreadService threadService, ThreadAdminService threadAdminService,
            PostReactionService postReactionService, PollService pollService, ConversationService conversationService,
            ProfilePostService profilePostService, BookmarkService bookmarkService) {
        this.threadService = threadService;
        this.threadAdminService = threadAdminService;
        this.postReactionService = postReactionService;
        this.pollService = pollService;
        this.conversationService = conversationService;
        this.profilePostService = profilePostService;
        this.bookmarkService = bookmarkService;
    }

    /**
     * Writes a message on a member's profile wall.
     */
    public ProfilePostDto seedWallPost(String owner, String author, String body) {
        return profilePostService.write(owner, author,
                new CreateProfilePostRequest(body));
    }

    /**
     * Makes one member like a profile post.
     */
    public void likeWallPost(long postId, String username) {
        profilePostService.toggleLike(postId, username);
    }

    /**
     * Starts a private conversation for the demo and plays the given turns
     * ({author, body} pairs); the first turn belongs to the creator.
     */
    public void seedConversation(String creator, List<String> recipients, String title, List<String[]> turns) {
        ConversationDetailDto conversation = conversationService.create(creator,
                new CreateConversationRequest(
                        title, recipients, turns.get(0)[1]));
        for (int index = 1; index < turns.size(); index++) {
            conversationService.reply(turns.get(index)[0], conversation.id(),
                    new ConversationMessageRequest(turns.get(index)[1]));
        }
    }

    /**
     * Creates a thread with its opening message.
     */
    public ThreadDetailDto createThread(String categorySlug, String author, CreateThreadRequest request) {
        return threadService.create(categorySlug, author, request, false);
    }

    /**
     * Fixes a seeded thread so it appears at the top of its board.
     */
    public ThreadListItemDto pinThread(long threadId) {
        return threadAdminService.moderate(threadId, "admin", new ModerateThreadRequest(true, false));
    }

    /**
     * Adds a reply to a seeded thread.
     */
    public void reply(long threadId, String username, String content) {
        threadService.replySeed(threadId, username, new ReplyRequest(content));
    }

    /**
     * Makes one member like the first message of a thread.
     */
    public void likeFirstPost(long threadId, String username) {
        postReactionService.react(firstPostIdOf(threadId), username, ReactionType.LIKE);
    }

    /**
     * Attaches a poll to a seeded thread and makes the given members vote in order.
     */
    public void seedPoll(long threadId, String question, List<String> options, List<String> voters) {
        var thread = threadService.requireThread(threadId);
        PollDto poll = pollService.create(thread, new CreatePollRequest(question, options));
        for (int index = 0; index < voters.size(); index++) {
            long optionId = poll.options().get(index % poll.options().size()).id();
            pollService.vote(threadId, voters.get(index), optionId);
        }
    }

    /**
     * Saves a thread into a member's bookmarks.
     */
    public void seedBookmark(long threadId, String username) {
        bookmarkService.toggle(threadId, username);
    }

    /**
     * Returns the identifier of the opening message of a thread.
     */
    public long firstPostIdOf(long threadId) {
        return threadService.get(threadId, null, 0, 1).posts().items().iterator().next().id();
    }
}
