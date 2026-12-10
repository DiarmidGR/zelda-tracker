$(document).ready(function () {
  $("[data-toggle=popover]")
    .popover({
      trigger: "focus",
      placement: "top",
      html: true
    })
    .on("mouseenter", function () {
      var _this = this;
      $(this).popover("show");
      $(".popover").on("mouseleave", function () {
        if (!$(_this).is(":hover")) {
          $(_this).popover("hide");
        }
      });
    })
    .on("mouseleave", function () {
      var _this = this;
      setTimeout(function () {
        if (!$(".popover:hover").length && !$(_this).is(":hover")) {
          $(_this).popover("hide");
        }
      }, 300);
    });
});

// - - - - - - - - - -
// get config values
// - - - - - - - - - -
$(document).ready(function () {
var totalpoh = $('.walkthrough').data('poh');
});

// - - - - - - - - - -
// handle <section> tags
// - - - - - - - - - -

$.fn.addItem = function(dt, dd) {
  this.append($('<dt/>').html(dt)).append($('<dd/>').html(dd));
}

function life(num) {
  var html = "";
  for(var i = 0; i < num; ++i) {
    if(i > 0 && i % 10 == 0) html += '<br />';
    html += '<img alt="Heart" src="http://www.zeldadungeon.net/GuidePics/Damage_4.gif" />';
  }
  return html;
}

function poh(num) {
  return '<img alt="Heart" src="http://www.zeldadungeon.net/GuidePics/Damage_' + (num % 4) + '.gif" /> ' + num + '/' + totalpoh;
}

$('.walkthrough:not(.wt2) section').each(function(idx, section) {

  // progress
  var progress = $('<dl/>');
  if(section.hasAttribute('life')) {
    progress.append($('<dt/>').html('Total Life'))
            .append($('<dd/>',{style:'line-height: 10px;'}).html(life($(section).attr('life'))));
//    progress.addItem('Total Life', life($(section).attr('life')));
  }
  if(section.hasAttribute('poh')) {
    progress.addItem('Heart Pieces', poh($(section).attr('poh')));
  }
  if(section.hasAttribute('masks')) {
    progress.addItem('Masks', '<img alt="Mask" src="http://www.zeldadungeon.net/Zelda05/Sprites/300.gif" /> ' + $(section).attr('masks') + '/24');
  }

  // new
  var newsec = $('<dl/>');
  $(section).find('new').prev('br').remove(); // first, remove wordpress's stupid <br> tags.
  $(section).find('new').detach().each(function(idx, item) {
    newsec.append($('<dt/>').html($(item).attr('cat')))
          .append($('<dd/>').html($(item).html()));
  });


  var summary = $('<div/>',{class:'summary'})
    .append($('<h2/>').html($(section).attr('title')))
    .append($('<aside/>').append($('<h6/>').html('Progress at this point')).append(progress))
    .append($('<aside/>').append($('<h6/>').html('New in this section')).append(newsec));
  $(section).prepend(summary);
});

// click to toggle summary sections
$('.walkthrough section > .summary aside h6').click(function() {
  $(this).parent().children('dl').slideToggle("fast", function() {
    $(this).parent().toggleClass('collapsed', !$(this).is(':visible'));
  });
});
// toggle by default in mobile
//if($(window).width() < 730) {
//  $('.walkthrough section > .summary aside dl').toggle();
//  $('.walkthrough section > .summary aside').addClass('collapsed');
//}


// - - - - - - - - - -
// handle <scrn> tags
// - - - - - - - - - -
$(document).ready(function () {
var imgdir = $('.walkthrough').data('imgdir');
$(':not(.wt2) scrn').each(function(idx, scrn) {
  // remove any <br> tags that WP inserted
  $(scrn).children('br').remove();

  // handle <img> tags within <scrn>
  var imgs = $(scrn).find('img');
  var numcols = $(scrn).attr('cols') || imgs.length;

  $(scrn).find('img').each(function(idx, img) {
    // generate img src
    $(img).attr('src', imgdir + $(img).attr('id'));

    // create the basic structure
    $(img).wrap($('<div/>').addClass('outwrap')); // outer div (contains captions)
    $(img).wrap($('<div/>').addClass('inwrap')); // inner div (contains inscriptions)
    var imgwrap = $(img).parent();

    // handle above
    var above = $(img).attr('above');
    if(above) imgwrap.before(above);

    // handle caption
    var caption = $(img).attr('cap');
    if(caption) imgwrap.after(caption);

    // handle top
    var top = $(img).attr('top');
    if(top) $(img).after($('<span/>').addClass('top').html(top));

    // handle bottom
    var bot = $(img).attr('bot');
    if(bot) $(img).after($('<span/>').addClass('bot').html(bot));
  });

  // finally, replace the scrn tags
  var content = $(scrn).html();
  $(scrn).replaceWith(
    $('<div/>').html(content)
               .addClass('scrn')
               .addClass('cols-' + numcols));
});
});

// click-to-enlarge
// enlarges (clones & grows) given element
function enlarge(elm) {
  var imgdir = $('.walkthrough').data('imgdir');
  var large = elm.clone().wrap('<div/>').parent().addClass('large');
  var img = large.find('img');
  img.attr('src', imgdir + img.attr('id').replace('-', ''));
  large.css('left', elm.position().left);
  large.css('top', elm.position().top);
  elm.before(large);
  setTimeout(function(){$(".large").addClass("enlarged");}, 0)
  var scrnoffset = large.closest('.scrn').offset().top;
  if( scrnoffset < $(window).scrollTop() ) {
    $('html, body').animate({
      scrollTop: scrnoffset
    }, 500);
  }
}
// dismisses (shrinks & removes) all given elements
function dismiss(elm) {
  elm.on('transitionend webkitTransitionEnd oTransitionEnd otransitionend MSTransitionEnd', function() {
    elm.remove();
  });
  elm.removeClass('enlarged');
};
// add click event
$(document).ready(function () {
$('.walkthrough').on('click', '.scrn img, .scrn span', function(e) { // '.scrn span' is included for inscriptions
  var img = $(e.target).siblings('img').addBack('img'); // find any siblings, including myself, that's an img (this assumes there's only one - all matches will be affected)
  if(img && img.attr('id') && img.attr('id').indexOf('-') >= 0) {
    var wrapper = img.closest('.outwrap');
    if(wrapper.parent().hasClass('large')) { // shrink it
      if(wrapper.parent().hasClass('enlarged')) { // unless it's already shrinking
        dismiss(wrapper.parent());
      }
    } else { // enlarge it
      dismiss(img.closest('.scrn').find('enlarged')); // shrink the others first
      enlarge(wrapper);
    }
  }
});
});