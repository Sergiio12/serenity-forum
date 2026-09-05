package com.serenity.forum.post;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Message likes: toggling, counters, trophies and author notifications.
 */
@Service
public class PostLikeService {

    private final PostRepository postRepository;
    private final PostLikeRepository postLikeRepository;
    private final UserRepository userRepository;
    private final TrophyService trophyService;
    private final NotificationService notificationService;

    public PostLikeService(PostRepository postRepository, PostLikeRepository postLikeRepository,
            UserRepository userRepository, TrophyService trophyService, NotificationService notificationService) {
        this.postRepository = postRepository;
        this.postLikeRepository = postLikeRepository;
        this.userRepository = userRepository;
        this.trophyService = trophyService;
        this.notificationService = notificationService;
    }

    /**
     * Toggles the caller's like on a message and updates all affected counters,
     * trophies and notifications.
     */
    @Transactional
    public LikeResultDto toggleLike(Long postId, String username) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser liker = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        boolean liked = postLikeRepository.existsByPostIdAndUserId(post.getId(), liker.getId());
        ForumUser author = post.getAuthor();
        if (liked) {
            postLikeRepository.deleteByPostId(post.getId());
            post.setLikeCount(post.getLikeCount() - 1);
            author.setLikesReceived(author.getLikesReceived() - 1);
        } else {
            PostLike like = new PostLike();
            like.setPost(post);
            like.setUser(liker);
            postLikeRepository.save(like);
            post.setLikeCount(post.getLikeCount() + 1);
            author.setLikesReceived(author.getLikesReceived() + 1);
            notifyAuthor(post, liker, author);
        }
        trophyService.awardNewTrophies(author);
        return new LikeResultDto(!liked, post.getLikeCount());
    }

    private void notifyAuthor(Post post, ForumUser liker, ForumUser author) {
        ForumThread thread = post.getThread();
        notificationService.notify(author, liker, NotificationType.LIKE, thread.getId(), thread.getTitle(),
                "A " + liker.getUsername() + " le gustó tu mensaje en «" + thread.getTitle() + "».");
    }
}
